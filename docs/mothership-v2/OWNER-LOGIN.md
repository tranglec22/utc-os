# Owner-only login (mothership-v2)

Added Saturday, December 5, 2026 (America/New_York). Experimental branch only. Not deployed anywhere.

## What it does

- One owner. Exactly one allowlisted email can sign in. There is no sign-up, no second user, and no "guest" mode.
- Server-side only. The passphrase hash, the session key, and the owner email live in server environment variables. None of them reach the browser, and nothing is stored in `localStorage`.
- Locked by default. If any owner setting is missing, malformed, or still the `.env.example` placeholder, every route sends you to `/login`, which shows **Locked** and no form. There is no fake signed-in state.
- Every room is gated. `src/proxy.ts` checks the session cookie on every request (pages, data requests, and `/api/*`, which answers 401). The rooms layout (`src/app/(vessel)/layout.tsx`) checks again on the server.

## How it works

| Piece | File |
| --- | --- |
| Passphrase hashing (scrypt, N=32768, r=8, p=1, random 16-byte salt, constant-time verify) | `apps/mothership/src/lib/auth/password.ts` |
| Reads and validates the env vars, rejects placeholders | `apps/mothership/src/lib/auth/config.ts` |
| Signed session token (HMAC-SHA256, 12-hour lifetime, bound to the owner email) | `apps/mothership/src/lib/auth/session.ts` |
| Access decision for every path (default deny) | `apps/mothership/src/lib/auth/gate.ts` |
| Failed-login limiter (5 failures → 15-minute lockout per client) | `apps/mothership/src/lib/auth/rate-limit.ts` |
| Request gate | `apps/mothership/src/proxy.ts` |
| Login screen and server action | `apps/mothership/src/app/login/` |
| Sign out (POST only, same-origin only) | `apps/mothership/src/app/logout/route.ts` |

Session cookie: `__Host-ms_owner_session`, `HttpOnly`, `Secure`, `SameSite=Lax`, `Path=/`. JavaScript on the page cannot read it.

Wrong email and wrong passphrase return the same message, and the hash check always runs so timing doesn't reveal the owner address. After a sign-in, the app only redirects to a same-site path (no open redirects).

Sign out clears the session cookie and the browser's HTTP cache (`Clear-Site-Data: "cache"`). It does **not** delete local app data such as Today entries or imported shell backups.

The service worker no longer caches pages. It caches only public static files (icons, the bridge image, build assets) and shows a content-free offline page when there's no connection. The old v1 cache, which held a copy of `/`, is deleted on update.

Signing out every device: change `MOTHERSHIP_SESSION_SECRET`. Changing `MOTHERSHIP_OWNER_EMAIL` also ends all sessions.

## Turning it on (Cody does this himself)

You don't need to buy anything or create any outside account for login. You need three server-only values.

1. On your own computer, in `apps/mothership`, run `npm run auth:hash`. Type a passphrase of at least 12 characters (it isn't shown). It prints `MOTHERSHIP_OWNER_PASSWORD_HASH` and a fresh `MOTHERSHIP_SESSION_SECRET`. It doesn't save or send anything.
2. Set these as **server** environment variables wherever the app runs:
   - `MOTHERSHIP_OWNER_EMAIL` — your email address
   - `MOTHERSHIP_OWNER_PASSWORD_HASH` — from step 1
   - `MOTHERSHIP_SESSION_SECRET` — from step 1
3. For a local test on plain `http://localhost`, also set `MOTHERSHIP_ALLOW_INSECURE_COOKIE=1`. Never set it on a real host; real hosts must use HTTPS.

Never commit these values, never name them `NEXT_PUBLIC_…`, and never paste them into the browser.

Hosting the app (Vercel, Render, or anything else) is a separate decision that needs your approval. Nothing here deploys it.

## Not built yet

- Account recovery. If the passphrase is lost, you set a new hash with `npm run auth:hash`.
- Multi-factor sign-in (passkey or authenticator app).
- A shared rate-limit store. The limiter lives in one server process, so several instances (as on Vercel) would each count separately.
- Saving sessions or the owner row in the database. The `users` table exists in the migrations, but login reads env vars today.
- A sign-in audit trail. Data writes are audited (see `DATA-MODEL.md`), but sign-ins and failed sign-ins are not logged yet.
