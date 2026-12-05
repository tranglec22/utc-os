# Hosting plan: Vercel + Neon Postgres

Written Saturday, December 5, 2026 (America/New_York). Experimental branch only.

**This is code and instructions only.** No Vercel or Neon account was created, nothing was deployed, no remote database was contacted, and there is no `vercel.json`. The hosted-database code path is tested only against a throwaway local stand-in (see "What is verified"). Treat Vercel and Neon themselves as **Unverified** until you connect your own and run the checks at the end.

Menu names on the Vercel and Neon websites change now and then. If a label below doesn't match, look for the closest one.

## What will not work on Vercel (and what to use instead)

| Piece | Why it won't work on Vercel | Use instead |
| --- | --- | --- |
| Local PGlite database (`pglite:` / `pglite://memory`) | Vercel functions have no persistent disk. A folder database is lost, and an in-memory one is erased between requests. | Hosted Postgres (Neon). The app refuses PGlite on Vercel and says so, so it can never look saved when it isn't. |
| Song folder (`MOTHERSHIP_MEDIA_DIR`) | There is no folder of your songs on Vercel. | `MOTHERSHIP_MEDIA_URLS` (https links to song files you host somewhere), or pick songs on your phone. Phone picks stay on that phone; they are not uploaded. |
| Failed-login lockout | The 5-tries lockout counter lives in one server process. Vercel runs many, so each one counts separately. | Use a long passphrase. A shared counter is not built yet (listed as Not built in `OWNER-LOGIN.md`). |
| `npm run db:migrate` (local) | It only touches a local folder, on purpose. | `npm run db:migrate:remote`, run on your own computer (below). |

Everything else (login, Today, Second Brain, Agent Board, Mission Control, Inbox, Workflows drafts, Files index, backup import and export) goes through the database when it is connected, and falls back to the device with an honest label when it is not.

## Accounts you create yourself

I can't and won't create these for you. Check each site's current plans and prices before you sign up. I didn't sign up for or pay for anything.

1. **Neon** (neon.tech): a hosted Postgres database.
2. **Vercel** (vercel.com): runs the Next.js app. Signing in with your GitHub account is the usual way.

## Step by step

### 1. Make your login values (your own computer)

In the repo folder `apps/mothership`:

```
npm install
npm run auth:hash
```

Type a passphrase of at least 12 characters. It prints `MOTHERSHIP_OWNER_PASSWORD_HASH` and a `MOTHERSHIP_SESSION_SECRET`. Keep them somewhere private (a password manager). They are not saved anywhere by the command. Details in `OWNER-LOGIN.md`.

### 2. Create the database on Neon

1. Create a Neon project. Pick a region close to where your Vercel functions will run (Vercel's default is fine to start with).
2. Open the project's connection details and copy the **pooled** connection string. It looks like `postgresql://USER:PASSWORD@HOST/DBNAME?sslmode=require`.
3. Keep it private. Anyone who has it can read and change your data. Never put it in the repo, a screenshot, or a chat.

The free tier may pause the database when idle. The first request after a pause can be slow (a few seconds). That is normal.

### 3. Create the tables (your own computer, once)

The app never changes the hosted database's structure. You do it on purpose, once, and again whenever a new migration file is added.

```
cd apps/mothership
export MOTHERSHIP_ALLOW_REMOTE_DB=1
export MOTHERSHIP_DATABASE_URL='postgresql://USER:PASSWORD@HOST/DBNAME?sslmode=require'   # your real string
npm run db:migrate:remote -- --dry-run     # connects, lists what is pending, changes nothing
npm run db:migrate:remote -- --yes         # applies the migrations
```

Needs Node 24 (the scripts use `--experimental-strip-types`). The command refuses to run without the flag, without a `postgres://` address, or without `--yes`. It never prints the address, user or password.

After it finishes, check that the restricted app role works. In Neon's SQL editor, as the owner role, run:

```
GRANT mothership_app TO "<the user in your connection string>";
```

Migration `0011` tries to do this for you, and the app's status message tells you if it still needs doing. (On some hosts creating a role isn't allowed. Then migration `0009` prints a notice and you create `mothership_app` with the host's own tools, then run the GRANT.)

### 4. Create the Vercel project

1. In Vercel, add a new project from the GitHub repo `tranglec22/utc-os`.
2. Set **Root Directory** to `apps/mothership`. Framework: Next.js (detected).
3. **Before the first deploy, decide how deploys happen.** Vercel's Git connection deploys on every push, and creates a preview for every branch. To stay in control, either:
   - turn off automatic deployments for the project (Git settings, or an "Ignored Build Step" that always exits 0), and deploy by hand from the dashboard or with `vercel deploy`, or
   - keep Git deploys but turn on **Deployment Protection** so previews need your Vercel sign-in.
   The site holds your private data, so don't leave a preview publicly reachable.
4. Add these **Environment Variables** (Production, and Preview if you use it):

| Name | Value |
| --- | --- |
| `MOTHERSHIP_OWNER_EMAIL` | your email address |
| `MOTHERSHIP_OWNER_PASSWORD_HASH` | from step 1 |
| `MOTHERSHIP_SESSION_SECRET` | from step 1 |
| `MOTHERSHIP_ALLOW_REMOTE_DB` | `1` |
| `MOTHERSHIP_DATABASE_URL` | your Neon pooled string from step 2 |
| `MOTHERSHIP_MEDIA_URLS` | optional: https links to songs |

Do **not** set `MOTHERSHIP_ALLOW_INSECURE_COOKIE` (it is for plain-http local testing only), `MOTHERSHIP_MEDIA_DIR`, or anything starting with `NEXT_PUBLIC_`. Mark the secrets as Sensitive if Vercel offers it.

5. Deploy by hand when you are ready.

### 5. Check it is real

Sign in on your phone, then:

- **Settings** shows the label **Saved to database** with a note like "Hosted Postgres at HOST:5432/DBNAME, over verified TLS."
- Add a task in **Agent Board**, close the browser, open the site on another device: it is still there.
- If you see **Saved on this device** instead, the note under it says why in plain words (for example "the database is behind by 2 migrations", "its TLS certificate could not be verified", or "the user name or password was not accepted"). Nothing is lost: the rooms keep working on the device.

### 6. Turning it off again

Remove `MOTHERSHIP_ALLOW_REMOTE_DB` (or the URL) in Vercel and redeploy. The rooms go back to the device. Nothing is deleted from Neon.

## How the hosted path is protected

- It only runs when **both** `MOTHERSHIP_ALLOW_REMOTE_DB=1` and a `postgres://` address are set. Either one alone connects to nothing.
- **TLS is always required and always verified.** An address asking for `sslmode=disable`, `allow`, `prefer` or `no-verify` is refused. A server that doesn't offer TLS, or whose certificate can't be verified, is refused.
- Host, user and database must be present. Unix sockets and extra host or certificate options in the address are refused.
- Error messages say what went wrong in words and never repeat the address, user name or password. The status route never returns them.
- Every request still runs as the restricted `mothership_app` role with the workspace set, so row-level security applies exactly as on the local database. If that role isn't usable the app says so instead of running as the owner.

## What is verified, and what is not

**Verified (local stand-in only):** 6 tests in `src/lib/server/remote.test.ts` run the real hosted-driver code (the `pg` package) against PGlite served over the Postgres wire protocol on 127.0.0.1, behind a small TLS front door with a throwaway certificate. They check:

- an untrusted certificate is refused
- a server with no TLS is refused
- all migrations apply over TLS, and re-running changes nothing
- the readiness check works
- the real data layer (documents, tasks, audit rows, 409 on a race) works over the driver
- the restricted role is in force
- a failed request rolls back and the connection pool keeps working
- the app wiring reports a plain-words reason (certificate, no TLS) and never repeats the password
- PGlite is refused when `VERCEL` is set

Config parsing and the refusals are unit-tested too.

**Unverified:**

- Anything about real Neon: its pooler, cold starts, role permissions, certificate chain, region speed.
- Anything about real Vercel: build, file tracing of `db/migrations`, environment variables, function limits.
- The `GRANT mothership_app` step on Neon's real permission model.
- Connection counts under real traffic (the pool is small: 3 per server instance).

## Not built yet

- A shared failed-login counter.
- Nightly backups of the hosted database (use Neon's own backup and restore).
- Moving data from a local PGlite database to Neon. Use **Settings → Export backup** and import it after sign-in on the hosted site, and the **Copy this device's … to the database** buttons for room data.
