import { defineConfig, devices } from "@playwright/test";
import { randomBytes, scryptSync } from "node:crypto";

/**
 * Three local servers from the same build:
 *   :3100  owner login configured (TEST-ONLY passphrase, generated hash, random session key)
 *          plus a throwaway in-memory PGlite database, so rooms save "to database"
 *   :3101  nothing configured, to prove the app stays locked
 *   :3102  owner login configured, database NOT available (a remote URL is given and must be refused),
 *          so rooms fall back to "on this device"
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
};

const SESSION_SECRET = randomBytes(48).toString("base64url");
const PASSWORD_HASH = testOnlyHash(E2E_OWNER_PASSPHRASE);
const ownerEnv = {
  ...blankAuth,
  MOTHERSHIP_OWNER_EMAIL: E2E_OWNER_EMAIL,
  MOTHERSHIP_OWNER_PASSWORD_HASH: PASSWORD_HASH,
  MOTHERSHIP_SESSION_SECRET: SESSION_SECRET,
  // Plain http on 127.0.0.1 during tests only.
  MOTHERSHIP_ALLOW_INSECURE_COOKIE: "1",
};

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
      env: { ...ownerEnv, MOTHERSHIP_DATABASE_URL: "pglite://memory" },
    },
    {
      command: "npx next start --port 3101",
      url: "http://127.0.0.1:3101/login",
      reuseExistingServer: false,
      timeout: 120000,
      env: blankAuth,
    },
    {
      command: "npx next start --port 3102",
      url: "http://127.0.0.1:3102/login",
      reuseExistingServer: false,
      timeout: 120000,
      // A remote-looking URL on purpose: the app must refuse it and fall back to the device.
      env: { ...ownerEnv, MOTHERSHIP_DATABASE_URL: "postgres://app:not-a-real-password@db.invalid:5432/mothership" },
    },
  ],
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
});
