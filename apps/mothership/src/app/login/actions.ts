"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { readAuthConfig } from "@/lib/auth/config";
import { safeNextPath } from "@/lib/auth/gate";
import { verifyPassword } from "@/lib/auth/password";
import { LoginRateLimiter } from "@/lib/auth/rate-limit";
import { createSessionToken, isOwnerEmail, sessionCookieName, SESSION_TTL_SECONDS } from "@/lib/auth/session";

export type LoginState = { status: "idle" | "error" | "locked"; message?: string; email?: string };

const limiter = new LoginRateLimiter();
const GENERIC_ERROR = "That email and passphrase don’t match the owner account.";

export async function loginAction(_prev: LoginState, formData: FormData): Promise<LoginState> {
  const config = readAuthConfig();
  if (!config.configured) {
    return { status: "locked", message: "Owner login is not configured on this server, so it stays locked." };
  }

  const headerStore = await headers();
  const clientKey = headerStore.get("x-forwarded-for")?.split(",")[0]?.trim() || headerStore.get("x-real-ip") || "direct";
  const waitMs = limiter.retryAfterMs(clientKey);
  if (waitMs > 0) {
    const minutes = Math.max(1, Math.ceil(waitMs / 60000));
    return {
      status: "error",
      message: `Too many attempts. Try again in about ${minutes} minute${minutes === 1 ? "" : "s"}.`,
      email: String(formData.get("email") ?? "").slice(0, 320),
    };
  }

  const email = String(formData.get("email") ?? "").slice(0, 320);
  const password = String(formData.get("password") ?? "").slice(0, 1024);
  // Always run the hash check, even for a wrong email, so timing doesn't reveal the owner address.
  const passwordOk = await verifyPassword(password, config.passwordHash);
  const emailOk = isOwnerEmail(email, config.ownerEmail);

  if (!passwordOk || !emailOk) {
    limiter.recordFailure(clientKey);
    // Keep the typed email so the owner only re-enters the passphrase.
    return { status: "error", message: GENERIC_ERROR, email };
  }

  limiter.recordSuccess(clientKey);
  const { token } = createSessionToken({ ownerEmail: config.ownerEmail, secret: config.sessionSecret });
  const cookieStore = await cookies();
  cookieStore.set(sessionCookieName(config.secureCookie), token, {
    httpOnly: true,
    secure: config.secureCookie,
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_TTL_SECONDS,
  });
  redirect(safeNextPath(formData.get("next")));
}
