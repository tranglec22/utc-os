import { defineConfig, devices } from "@playwright/test";
import { randomBytes, scryptSync } from "node:crypto";
import { ensureE2eMedia } from "./tests/e2e-media";

/**
 * Local servers from the same build:
 *   :3100  owner login configured with a TEST-ONLY passphrase (generated hash, random session key),
 *          plus a temp media folder of synthetic test tones for the music player
 *   :3102  same owner login, NO media configured: proves the player's honest empty state
 *   :3101  nothing configured, to prove the app stays locked
 * These values exist only for this local test run. They are not real credentials.
 */
export const E2E_OWNER_EMAIL = "owner@mothership.test";
export const E2E_OWNER_PASSPHRASE = "playwright test passphrase, not a secret";

function testOnlyHash(passphrase: string): string {
  const salt = randomBytes(16);
  const hash = scryptSync(passphrase, salt, 32, { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });
  return ["scrypt", "v1", 32768, 8, 1, salt.toString("base64url"), hash.toString("base64url")].join("$");
}

const blankAuth = {
  MOTHERSHIP_OWNER_EMAIL: "",
  MOTHERSHIP_OWNER_PASSWORD_HASH: "",
  MOTHERSHIP_SESSION_SECRET: "",
  MOTHERSHIP_ALLOW_INSECURE_COOKIE: "",
  // Music sources: blank unless a server below sets them.
  MOTHERSHIP_MEDIA_DIR: "",
  MOTHERSHIP_MEDIA_URLS: "",
  MOTHERSHIP_MEDIA_MANIFEST: "",
};
const e2eMediaDir = ensureE2eMedia();

export default defineConfig({
  testDir: "./tests",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  use: {
    baseURL: "http://127.0.0.1:3100",
    trace: "off",
  },
  webServer: [
    {
      command: "npx next start --port 3100",
      url: "http://127.0.0.1:3100/login",
      reuseExistingServer: false,
      timeout: 120000,
      env: {
        ...blankAuth,
        MOTHERSHIP_OWNER_EMAIL: E2E_OWNER_EMAIL,
        MOTHERSHIP_OWNER_PASSWORD_HASH: testOnlyHash(E2E_OWNER_PASSPHRASE),
        MOTHERSHIP_SESSION_SECRET: randomBytes(48).toString("base64url"),
        // Plain http on 127.0.0.1 during tests only.
        MOTHERSHIP_ALLOW_INSECURE_COOKIE: "1",
        MOTHERSHIP_MEDIA_DIR: e2eMediaDir,
      },
    },
    {
      command: "npx next start --port 3102",
      url: "http://127.0.0.1:3102/login",
      reuseExistingServer: false,
      timeout: 120000,
      env: {
        ...blankAuth,
        MOTHERSHIP_OWNER_EMAIL: E2E_OWNER_EMAIL,
        MOTHERSHIP_OWNER_PASSWORD_HASH: testOnlyHash(E2E_OWNER_PASSPHRASE),
        MOTHERSHIP_SESSION_SECRET: randomBytes(48).toString("base64url"),
        MOTHERSHIP_ALLOW_INSECURE_COOKIE: "1",
      },
    },
    {
      command: "npx next start --port 3101",
      url: "http://127.0.0.1:3101/login",
      reuseExistingServer: false,
      timeout: 120000,
      env: blankAuth,
    },
  ],
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
});
