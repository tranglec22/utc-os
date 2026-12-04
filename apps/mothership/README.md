# UTC.OS Mothership (experimental)

This is the Phase 1 rebuild of Cosmic Mothership. It lives beside the original static shell and is **not** the live site.

- Live site (unchanged, served from `main`): https://tranglec22.github.io/utc-os/
- Branch: `experimental/mothership-v2`
- Do not deploy, publish, or point GitHub Pages at this folder without Cody's approval.

## Run locally

```bash
cd apps/mothership
npm install
npm run dev    # http://localhost:3100
```

```bash
npm run typecheck
npm run lint
npm run test
npm run build
```

## What is real in Phase 1

- Command Center landing, using the locked bridge reference image and sampled tokens.
- Navigation to every department room.
- Rooms that are not built show an honest "Not built yet" state.
- Today reads local / imported data only.
- Settings can import a `utcos-shell-backup` file (credentials excluded, old keys are not deleted).
- UP2CODE / Lil Wiz-Nap coin, offline indicator, PWA service worker, and a persistent mini-player shell that does not remount on navigation.
- Room transitions as specified in `docs/mothership-v2/ROOM-TRANSITIONS.md`.

AXION, agents, music, Job Radar, and other departments are not connected. No provider keys are stored by this app.
