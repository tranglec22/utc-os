import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { readAuthConfig, AUTH_ENV } from "./config.ts";
import { decideAccess, safeNextPath } from "./gate.ts";
import { hashPassword, isValidPasswordHash, verifyPassword } from "./password.ts";
import { LoginRateLimiter } from "./rate-limit.ts";
import { createSessionToken, isOwnerEmail, sessionCookieName, verifySessionToken, SESSION_TTL_SECONDS } from "./session.ts";

const PASS = "test-only passphrase, not a secret";
const SECRET = "test-only-session-key-0123456789abcdefghijklmnop";
const OWNER = "owner@mothership.test";

let cachedHash: string | undefined;
async function ownerHash() {
  cachedHash ??= await hashPassword(PASS);
  return cachedHash;
}
async function configuredEnv(extra: Record<string, string> = {}) {
  return {
    [AUTH_ENV.ownerEmail]: OWNER,
    [AUTH_ENV.passwordHash]: await ownerHash(),
    [AUTH_ENV.sessionSecret]: SECRET,
    ...extra,
  };
}

// ---- password ----
test("passphrase hashes verify, and wrong or malformed input is rejected", async () => {
  const hash = await ownerHash();
  assert.ok(isValidPasswordHash(hash));
  assert.match(hash, /^scrypt\$v1\$32768\$8\$1\$/);
  assert.equal(await verifyPassword(PASS, hash), true);
  assert.equal(await verifyPassword(PASS + " ", hash), false);
  assert.equal(await verifyPassword("", hash), false);
  assert.equal(await verifyPassword(PASS, "scrypt$v1$1$1$1$AAAA$BBBB"), false);
  assert.equal(await verifyPassword(PASS, "not-a-hash"), false);
  await assert.rejects(() => hashPassword("short"), /at least 12/);
  assert.notEqual(await hashPassword(PASS), hash, "salts are random");
});

// ---- config (locked by default) ----
test("no env at all means locked, with every missing name listed", () => {
  const config = readAuthConfig({});
  assert.equal(config.configured, false);
  if (!config.configured) {
    assert.equal(config.problems.length, 3);
    assert.ok(config.problems.some((p) => p.includes(AUTH_ENV.ownerEmail)));
    assert.ok(config.problems.some((p) => p.includes(AUTH_ENV.passwordHash)));
    assert.ok(config.problems.some((p) => p.includes(AUTH_ENV.sessionSecret)));
  }
});

test("the committed .env.example placeholders never unlock the app", () => {
  const text = readFileSync(new URL("../../../.env.example", import.meta.url), "utf8");
  const env: Record<string, string> = {};
  for (const line of text.split("\n")) {
    const m = /^([A-Z0-9_]+)=(.*)$/.exec(line.trim());
    if (m) env[m[1]] = m[2];
  }
  assert.ok(env[AUTH_ENV.ownerEmail] && env[AUTH_ENV.passwordHash] && env[AUTH_ENV.sessionSecret]);
  const config = readAuthConfig(env);
  assert.equal(config.configured, false);
  assert.equal(env[AUTH_ENV.allowInsecureCookie], undefined, "insecure cookie flag must stay commented out");
});

test("weak or partial configuration stays locked", async () => {
  const good = await configuredEnv();
  assert.equal(readAuthConfig({ ...good, [AUTH_ENV.sessionSecret]: "too-short" }).configured, false);
  assert.equal(readAuthConfig({ ...good, [AUTH_ENV.passwordHash]: "plaintext-passphrase" }).configured, false);
  assert.equal(readAuthConfig({ ...good, [AUTH_ENV.ownerEmail]: "not-an-email" }).configured, false);
  assert.equal(readAuthConfig({ ...good, [AUTH_ENV.ownerEmail]: "" }).configured, false);
  const ok = readAuthConfig(good);
  assert.equal(ok.configured, true);
  if (ok.configured) assert.equal(ok.secureCookie, true, "cookies are Secure unless explicitly opted out");
  const local = readAuthConfig({ ...good, [AUTH_ENV.allowInsecureCookie]: "1" });
  assert.equal(local.configured && local.secureCookie, false);
});

test("owner email check is exact apart from case and surrounding spaces", () => {
  assert.equal(isOwnerEmail(" Owner@Mothership.TEST ", OWNER), true);
  assert.equal(isOwnerEmail("owner@mothership.test.evil", OWNER), false);
  assert.equal(isOwnerEmail("someone@mothership.test", OWNER), false);
  assert.equal(isOwnerEmail("", OWNER), false);
});

// ---- sessions ----
test("session tokens verify for the owner and fail when tampered, expired, re-keyed, or re-owned", () => {
  const now = 1_800_000_000;
  const { token } = createSessionToken({ ownerEmail: OWNER, secret: SECRET, nowSeconds: now });
  const opts = { ownerEmail: OWNER, secret: SECRET };
  assert.equal(verifySessionToken(token, { ...opts, nowSeconds: now + 60 }).ok, true);

  const [v, body, sig] = token.split(".");
  const forged = JSON.parse(Buffer.from(body, "base64url").toString());
  forged.exp = now + SESSION_TTL_SECONDS * 100;
  const forgedBody = Buffer.from(JSON.stringify(forged)).toString("base64url");
  assert.deepEqual(verifySessionToken(`${v}.${forgedBody}.${sig}`, { ...opts, nowSeconds: now }), {
    ok: false,
    reason: "bad-signature",
  });
  assert.equal(verifySessionToken(`${token}x`, { ...opts, nowSeconds: now }).ok, false);
  assert.deepEqual(verifySessionToken(token, { ...opts, nowSeconds: now + SESSION_TTL_SECONDS + 1 }), {
    ok: false,
    reason: "expired",
  });
  assert.equal(
    verifySessionToken(token, { ownerEmail: OWNER, secret: SECRET + "-rotated", nowSeconds: now }).ok,
    false,
    "rotating the secret signs everyone out",
  );
  assert.deepEqual(verifySessionToken(token, { ownerEmail: "new@mothership.test", secret: SECRET, nowSeconds: now }), {
    ok: false,
    reason: "not-owner",
  });
  assert.deepEqual(verifySessionToken(undefined, opts), { ok: false, reason: "missing" });
  assert.deepEqual(verifySessionToken("garbage", opts), { ok: false, reason: "malformed" });
});

test("secure cookies use the __Host- prefix", () => {
  assert.equal(sessionCookieName(true), "__Host-ms_owner_session");
  assert.equal(sessionCookieName(false), "ms_owner_session");
});

// ---- gate ----
test("gate: when not configured, every route is closed and only /login is reachable", () => {
  const config = readAuthConfig({});
  const anyToken = "v1.e30.AAAA";
  assert.deepEqual(decideAccess({ pathname: "/", token: anyToken, config }), { action: "redirect", location: "/login" });
  assert.deepEqual(decideAccess({ pathname: "/settings", token: undefined, config }), {
    action: "redirect",
    location: "/login?next=%2Fsettings",
  });
  assert.deepEqual(decideAccess({ pathname: "/api/anything", token: anyToken, config }), { action: "unauthorized" });
  assert.deepEqual(decideAccess({ pathname: "/login", token: anyToken, config }), { action: "allow" });
});

test("gate: configured app needs a valid owner session for every room and API", async () => {
  const config = readAuthConfig(await configuredEnv());
  assert.equal(config.configured, true);
  if (!config.configured) return;
  const now = 1_800_000_000;
  const { token } = createSessionToken({ ownerEmail: OWNER, secret: SECRET, nowSeconds: now });

  for (const pathname of ["/", "/rooms/today", "/rooms/bot-city", "/settings"]) {
    assert.equal(decideAccess({ pathname, token: undefined, config, nowSeconds: now }).action, "redirect", pathname);
    assert.deepEqual(decideAccess({ pathname, token, config, nowSeconds: now }), { action: "allow" }, pathname);
  }
  assert.deepEqual(
    decideAccess({ pathname: "/rooms/today", search: "?tab=habits", token: undefined, config, nowSeconds: now }),
    { action: "redirect", location: "/login?next=%2Frooms%2Ftoday%3Ftab%3Dhabits" },
  );
  assert.deepEqual(decideAccess({ pathname: "/api/memories", token: "bad", config, nowSeconds: now }), {
    action: "unauthorized",
  });
  assert.deepEqual(decideAccess({ pathname: "/login", token, config, nowSeconds: now }), {
    action: "redirect",
    location: "/",
  });
  assert.deepEqual(decideAccess({ pathname: "/logout", token: undefined, config }), { action: "allow" });
});

test("post-login redirect only goes to same-site paths", () => {
  assert.equal(safeNextPath("/rooms/today?x=1"), "/rooms/today?x=1");
  for (const bad of ["https://evil.test", "//evil.test", "/\\evil.test", "javascript:alert(1)", "rooms", "/login", "/logout", "", undefined, 42]) {
    assert.equal(safeNextPath(bad), "/", String(bad));
  }
});

// ---- rate limit ----
test("five failed logins lock that client out for fifteen minutes", () => {
  const limiter = new LoginRateLimiter();
  const t0 = 1_000_000;
  for (let i = 0; i < 4; i += 1) limiter.recordFailure("ip-a", t0 + i);
  assert.equal(limiter.retryAfterMs("ip-a", t0 + 10), 0);
  limiter.recordFailure("ip-a", t0 + 20);
  assert.ok(limiter.retryAfterMs("ip-a", t0 + 30) > 14 * 60 * 1000);
  assert.equal(limiter.retryAfterMs("ip-b", t0 + 30), 0, "other clients are unaffected");
  assert.equal(limiter.retryAfterMs("ip-a", t0 + 16 * 60 * 1000), 0, "lockout expires");
  limiter.recordFailure("ip-c", t0);
  limiter.recordSuccess("ip-c");
  assert.equal(limiter.retryAfterMs("ip-c", t0 + 1), 0);
});
