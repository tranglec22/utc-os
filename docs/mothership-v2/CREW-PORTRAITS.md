# Crew portraits

Recorded Friday, December 4, 2026 (America/New_York), from Cody's confirmation the same day.

This is a roster-status record for the mothership-v2 rebuild. It does not mean the portraits are already on screen. The app still renders generic hologram silhouettes for every agent. The `portraitStatus` field on each entry in `apps/mothership/src/lib/agents.ts` matches the table below (`confirmed`, `pending-cody`, or `stand-in`) and does not change visuals by itself.

Source of the confirmed stills: Cody's ChatGPT site, `utc-os-app.tranglec.chatgpt.site/agents/`.

## Status

| Agent | Status | Source file | Look (locked when confirmed) |
| --- | --- | --- | --- |
| Margaret | confirmed | `margaret-portrait.webp` | Woman in a purple and gold robe with a scepter. |
| Kara | confirmed | `kara-portrait.webp` | Woman in a black and gold robe holding a tablet. |
| Jarvis | confirmed | `jarvis-portrait.webp` | Man in a black and gold armored coat holding a glowing orb. Matches the "Jarvis: The System Core" poster in the ChatGPT library. |
| Sauce Sensei | confirmed | `sauce-sensei-portrait.webp` | Younger man in a gold embroidered robe with round glasses. See the decision below. |
| Bastion | pending-cody | — | Cody will generate a new image. Do not invent a stand-in portrait in the meantime. |
| Pepper | pending-cody | — | Cody will generate a new image. Do not invent a stand-in portrait in the meantime. |
| AXION | stand-in | — | Master intelligence. Not in the `AGENTS` roster. The gold sphere is the current stand-in, not a portrait. |
| Prime | stand-in | — | Generic hologram silhouette. |
| Claude Code | stand-in | — | Generic hologram silhouette. |
| Hermes | stand-in | — | Generic hologram silhouette. |
| Vega | stand-in | — | Generic hologram silhouette. |
| Forge | stand-in | — | Generic hologram silhouette. |
| Muse | stand-in | — | Generic hologram silhouette. |
| Ledger | stand-in | — | Generic hologram silhouette. |
| Statute | stand-in | — | Generic hologram silhouette. |
| Archive | stand-in | — | Generic hologram silhouette. |

Any other agent that is added later stays a `stand-in` until Cody confirms a portrait.

## Sauce Sensei decision

The correct Sauce Sensei look is the younger man in the gold embroidered robe with round glasses (`sauce-sensei-portrait.webp`).

Do **not** use the older, bald, bearded "SauceSensei character design sheet" version that also appears in the ChatGPT library. That sheet is a rejected alternative, not the locked portrait.

## Image files are not in this repo

The portrait files are not committed. This repository is public, so putting the images on `experimental/mothership-v2` would publish them.

Local copies, for work on this machine only, are in:

- `/home/box/Downloads` — includes `margaret-portrait.webp`, `kara-portrait.webp`, `jarvis-portrait.webp`, and `sauce-sensei-portrait.webp`, plus ChatGPT-library exports such as `Jarvis: The System Core.png` and the rejected `SauceSensei character design sheet.png`.
- `/workspace/crew-image-hunt/chatgpt/` — working copies from the same hunt (`margaret.jpg`, `kara.jpg`, `jarvis.jpg`, `jarvis-system-core.jpg`, `sauce-sensei.jpg`, and the rejected `sauce-sensei-sheet.jpg`).

Wire the confirmed files into the app only after Cody decides they can be public, or after they live behind a private asset path.
