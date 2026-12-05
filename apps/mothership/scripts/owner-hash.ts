/**
 * Run this yourself, on your own machine:
 *   npm run auth:hash
 * It asks for your passphrase (not echoed), then prints:
 *   - MOTHERSHIP_OWNER_PASSWORD_HASH (safe to store as a server env var; it is not the passphrase)
 *   - a freshly generated MOTHERSHIP_SESSION_SECRET
 * Nothing is written to disk or sent anywhere.
 */
import { randomBytes } from "node:crypto";
import { stdin, stdout } from "node:process";
import { hashPassword, MIN_PASSPHRASE_LENGTH } from "../src/lib/auth/password.ts";

function readHidden(prompt: string): Promise<string> {
  return new Promise((resolve) => {
    stdout.write(prompt);
    if (!stdin.isTTY) {
      let data = "";
      stdin.setEncoding("utf8");
      stdin.on("data", (chunk) => (data += chunk));
      stdin.on("end", () => resolve(data.replace(/\r?\n$/, "")));
      return;
    }
    let value = "";
    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding("utf8");
    const onData = (ch: string) => {
      if (ch === "\r" || ch === "\n") {
        stdin.setRawMode(false);
        stdin.pause();
        stdin.off("data", onData);
        stdout.write("\n");
        resolve(value);
      } else if (ch === "\u0003") {
        process.exit(130);
      } else if (ch === "\u007f") {
        value = value.slice(0, -1);
      } else {
        value += ch;
      }
    };
    stdin.on("data", onData);
  });
}

const passphrase = await readHidden(`Owner passphrase (min ${MIN_PASSPHRASE_LENGTH} chars): `);
if (stdin.isTTY) {
  const again = await readHidden("Repeat passphrase: ");
  if (again !== passphrase) {
    console.error("Passphrases did not match. Nothing was generated.");
    process.exit(1);
  }
}
try {
  const hash = await hashPassword(passphrase);
  console.log("\nAdd these as SERVER-ONLY environment variables (never NEXT_PUBLIC_, never in git):\n");
  console.log(`MOTHERSHIP_OWNER_PASSWORD_HASH=${hash}`);
  console.log(`MOTHERSHIP_SESSION_SECRET=${randomBytes(48).toString("base64url")}`);
  console.log("MOTHERSHIP_OWNER_EMAIL=<your own email address>");
} catch (error) {
  console.error((error as Error).message);
  process.exit(1);
}
