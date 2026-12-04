# Migration plan

Recorded Friday, December 4, 2026 (America/New_York).
This follows section 47 of Cody's UTC.OS V2 directive. It is a plan, not work already done.

## Constraints

- Work only on `experimental/mothership-v2`.
- Do not overwrite `main`, change GitHub Pages or Render, deploy, publish, spend money, create credentials, or contact anyone without Cody's approval.
- Do not use Lovable.
- Do not connect experimental code to production data without isolation and approval.
- Never claim something works unless it was read or tested.

## Section 47 order, and where we are

1. Inspect the current repository and routes — **done** (see `BASELINE.md` and `/workspace/utc-os-v2-notes/INVENTORY.md`).
2. Identify existing functional code — **done**.
3. Identify fixtures, stubs, and disconnected features — **done**.
4. Document existing and missing capabilities — **done** (`FEATURE-STATUS.md`).
5. Preserve original assets and data formats — **recorded**; preservation work continues in Phase 1.
6. Establish a regression-test baseline — **started** (`tests/shell-backup-roundtrip.test.js`, plus existing server tests).
7. Create a migration plan — **this file**.
8. Develop the alternative interface — not started.
9. Integrate functional backend services — not started.
10. Test all features — not started (beyond the baseline tests).
11. Produce a side-by-side comparison — not started.

## What must be preserved

- Live site stays on `main`: https://tranglec22.github.io/utc-os/
- Backup format `utcos-shell-backup` version 1, prefix `utcos-shell:`, and the data keys listed in `BASELINE.md`.
- Export must keep omitting `aiKey`, `aiVerified`, `coreKey`, and `coreVerified`. Import must keep this device's credentials and reject non-prefixed or invalid keys.
- App icons in `icons/`.
- Agent portraits and other artwork are **not in this repo**. Find them and identity-lock them before making new pictures. Do not generate replacements.
- Current hash routes should stay reachable or get a deliberate compatible replacement (section 49).

The new app should sit beside the old shell at first, so the live site keeps working.

## Base for this branch

Started from plain `main` (`e0b9074`). These stay out until their own later steps, after Cody confirms:

- PR #18 `ccr-fa2fbc82-gooq0f` — working music player (local files, Drive share links, IndexedDB library).
- `feature/lil-wiznap-release-command-20261021` — local release-command drafts.

Do not merge `feature/living-mothership-ui` (PR #2); it would delete `server/`.

## Phase plan (section 48)

Each step should be small and testable. No deploys or new credentials unless Cody says so.

**Phase 1 — foundation (current)**  
Design tokens from `DESIGN-ANCHOR.md`, a Next.js / TypeScript app next to the old shell, bridge navigation with unbuilt rooms clearly labeled, a read-only importer for `utcos-shell:` data, database schema v2 (keep existing memory and vault tables; add users, sessions, agents including Pepper, tasks, approvals, events), owner login to replace the shared browser key, and a service worker with an honest offline indicator.

**Phase 2 — AXION, routing, providers, Second Brain, unified chat**  
Includes owner ask 2 (multi-model engine, below).

**Phase 3 — Mission Control, Bot City, approvals, tools, Skills Engine, automation.**

**Phase 4 — Google Drive, file management, jukebox, library, persistent player**  
This is the natural time to evaluate PR #18, not before.

**Phase 5 — Mastering, visualizers, PhotoCraft, Album Builder, release management**  
Natural time to evaluate the release-command branch.

**Phase 6 — UP2CODE, Job Radar, Forge, Social Command Center, personal operations.**

**Phase 7 — remaining departments, including Survival Academy, advanced integrations, offline work, and optimization.**  
Includes owner ask 1 (survival guides, below).

## Owner ask 1 — log the survival guides into Second Brain / Survival Academy

Cody wants the 18 Canva survival guides and the springs map logged into Second Brain and Survival Academy (spec section 33, Pepper). They are **not in this repo today**. Do not publish them. Do not ingest them into a live server until Phase 7 (or an earlier agreed step) and Cody approves.

Catalog (private Canva links; local PNGs stay on this machine, not copied into the public repo unless Cody asks):

Springs map — [DAHclXqkw9k](https://www.canva.com/design/DAHclXqkw9k/edit) — `/workspace/springs-map/springs-near-east-pittsburgh.png`

1. How to Make a Self-Bow — [DAHcltWoRKE](https://www.canva.com/design/DAHcltWoRKE/edit) — `/workspace/bushcraft-infographics/01-how-to-make-a-self-bow.png`
2. Weather, Storms & Solar — [DAHclvpJ1sY](https://www.canva.com/design/DAHclvpJ1sY/edit) — `/workspace/bushcraft-infographics/02-weather-storms-solar.png`
3. Radio Communication — [DAHclvk1yto](https://www.canva.com/design/DAHclvk1yto/edit) — `/workspace/bushcraft-infographics/03-radio-communication.png`
4. Water Purification — [DAHcliPTjbA](https://www.canva.com/design/DAHcliPTjbA/edit) — `/workspace/bushcraft-infographics/04-water-purification.png`
5. First Aid — [DAHcluX1AmU](https://www.canva.com/design/DAHcluX1AmU/edit) — `/workspace/bushcraft-infographics/05-first-aid.png`
6. Fire Starting — [DAHclx3ObKg](https://www.canva.com/design/DAHclx3ObKg/edit) — `/workspace/bushcraft-infographics/06-fire-starting.png`
7. Shelter — [DAHcl3Oi6eI](https://www.canva.com/design/DAHcl3Oi6eI/edit) — `/workspace/bushcraft-infographics/07-shelter.png`
8. Lanterns, Torches & Backup Light — [DAHcl62R-dI](https://www.canva.com/design/DAHcl62R-dI/edit) — `/workspace/bushcraft-infographics/08-lanterns-torches-backup-light.png`
9. Knife Use & Sharpening — [DAHclyT8_S4](https://www.canva.com/design/DAHclyT8_S4/edit) — `/workspace/bushcraft-infographics/09-knife-use-sharpening.png`
10. Fishing — [DAHcl4IzBIg](https://www.canva.com/design/DAHcl4IzBIg/edit) — `/workspace/bushcraft-infographics/10-fishing.png`
11. Knots — [DAHcmHNhHNg](https://www.canva.com/design/DAHcmHNhHNg/edit) — `/workspace/bushcraft-infographics/11-knots.png`
12. Foraging in Western PA — [DAHcmG2Rt6o](https://www.canva.com/design/DAHcmG2Rt6o/edit) — `/workspace/bushcraft-infographics/12-foraging-western-pa.png`
13. Cordage & Natural Rope — [DAHcmH8NHzM](https://www.canva.com/design/DAHcmH8NHzM/edit) — `/workspace/bushcraft-infographics/13-cordage-natural-rope.png`
14. Signaling for Rescue — [DAHcmaprySc](https://www.canva.com/design/DAHcmaprySc/edit) — `/workspace/bushcraft-infographics/14-signaling-for-rescue.png`
15. Animal Trapping Basics — [DAHcmfOjItg](https://www.canva.com/design/DAHcmfOjItg/edit) — `/workspace/bushcraft-infographics/15-animal-trapping-basics.png`
16. Seed Saving & Gardening — [DAHcmYwyxTg](https://www.canva.com/design/DAHcmYwyxTg/edit) — `/workspace/bushcraft-infographics/16-seed-saving-basic-gardening.png`
17. Bartering & Trade Goods — [DAHcmWpZHeo](https://www.canva.com/design/DAHcmWpZHeo/edit) — `/workspace/bushcraft-infographics/17-bartering-trade-goods.png`
18. Personal Defense & Awareness — [DAHcmb-9Axk](https://www.canva.com/design/DAHcmb-9Axk/edit) — `/workspace/bushcraft-infographics/18-personal-defense-awareness.png`

There is also an old unused bow draft in Canva (`DAHclpiANIM`). Do not treat it as part of the official set.

When the time comes: add Pepper; create Survival Academy as a department that can also work on its own (section 33); store titles, topics, Canva IDs, and file references as Second Brain knowledge (private, not in the public feed); do not auto-share externally.

## Owner ask 2 — cross-model communication through AXION

Cody wants Grok, ChatGPT, Claude, Hermes, and other models to talk through AXION's multi-model engine (section 6), with keys held server-side (section 37).

This belongs in **Phase 2**, after login and the vault exist.

Plan:

- Keys live only on the server (environment or the encrypted vault). Never in `localStorage`, never in client bundles, never in git.
- A provider registry: xAI / Grok, OpenAI / ChatGPT, Anthropic / Claude, Hermes (and later Gemini, Codex-compatible, local models). Official APIs only. Never show a “Connected” badge unless a real test succeeds.
- AXION picks a model for the task, allows a manual override, streams replies, falls back if a provider fails, tracks usage and cost, and can pause or cancel work.
- Agents may consult each other only through AXION, with the same approval rules as any other action.
- The current browser OpenAI key path is a compatibility bridge only. It should not be the production design.

No provider accounts or keys will be created until Cody approves.

## Known gaps that block later steps

- The year-3000 reference image file was not on the machine that wrote the design anchor; tokens came from Cody's written description.
- Agent portraits are not in this repo.
- Whether the Render Agent Core is running, and whether GitHub secrets such as `XAI_API_KEY` are set, is unknown (those systems were not called).
- A GitHub Actions workflow for the backup test could not be added: the login used to push does not have the `workflow` scope. The test runs locally with `node --test tests/shell-backup-roundtrip.test.js`. A draft workflow is saved at `/workspace/utc-os-v2-notes/shell-backup.yml` for Cody to add later if he wants.

## Rollback

Delete or close `experimental/mothership-v2`. Leave `main`, Pages, and Render untouched. Phone data in `utcos-shell:` is not affected by this branch until an importer is actually used, and even then the importer should be read-first and should not delete old keys.
