# Crew portraits

Updated Saturday, December 5, 2026 (America/New_York).

This is a roster-status record for the mothership-v2 rebuild. It does not mean the portraits or character cards are already on screen. The app still renders generic hologram silhouettes for every agent. The `portraitStatus` field on each entry in `apps/mothership/src/lib/agents.ts` matches the table below (`confirmed`, `pending-cody`, or `stand-in`) and does not, by itself, swap in card art.

The `Agent` type has no voice-profile, activation, description, or summary fields. Voice, activation, and Kara's routing duties live only in this document. Visible `role` strings in `agents.ts` are unchanged.

## Status

| Agent | Status | Official card (local) | Earlier still (local) | Notes |
| --- | --- | --- | --- | --- |
| Margaret | confirmed | `margaret.png` | `margaret-portrait.webp` | Official card is the latest source. Earlier ChatGPT still: woman in a purple and gold robe with a scepter. |
| Kara | confirmed | `kara.png` | `kara-portrait.webp` | App role stays Chief of Staff. She is the main assistant: runs the daily schedule, routes tasks to the best-suited agents, and escalates to CEO Margaret when needed. Card department label: Scheduling & Logistics. Earlier still: woman in a black and gold robe holding a tablet. |
| Jarvis | confirmed | `jarvis.png` | `jarvis-portrait.webp` | Official card is the latest source. Earlier ChatGPT still: man in a black and gold armored coat holding a glowing orb, matching the "Jarvis: The System Core" poster. |
| Sauce Sensei | confirmed | `sauce-sensei.png` (alternate) | `sauce-sensei-portrait.webp` (official on-screen look) | See [Sauce Sensei looks](#sauce-sensei-looks). Decided December 5, 2026: the original robe-and-glasses still is the official on-screen look. The bucket-hat card is an alternate. |
| Bastion | confirmed | `bastion.png` | — | Confirmed from the official card, December 4, 2026. |
| Pepper | confirmed | `pepper.png` | — | Confirmed from the official card, December 4, 2026. |
| Casanova | confirmed | `casanova.png` | — | New agent, not previously in the roster. Added to `AGENTS` as core, with stand-in hologram visuals. |
| Lil Wiznap (Cody Trangle) | commander (not an AI agent) | `lil-wiznap.png` | — | The commander and owner. Not added to `AGENTS`. |
| AXION | stand-in | — | — | Master intelligence. Not in the `AGENTS` roster. The gold sphere is the current stand-in, not a portrait. |
| Prime | stand-in | — | — | Generic hologram silhouette. |
| Claude Code | stand-in | — | — | Generic hologram silhouette. |
| Hermes | stand-in | — | — | Generic hologram silhouette. |
| Vega | stand-in | — | — | Generic hologram silhouette. |
| Forge | stand-in | — | — | Generic hologram silhouette. |
| Muse | stand-in | — | — | Generic hologram silhouette. |
| Ledger | stand-in | — | — | Generic hologram silhouette. |
| Statute | stand-in | — | — | Generic hologram silhouette. |
| Archive | stand-in | — | — | Generic hologram silhouette. |

Any other agent that is added later stays a `stand-in` until Cody confirms a portrait.

Displayed `role` strings already on the roster stay as they are so hologram captions do not shift. Examples: Margaret remains "CEO / Executive Intelligence", Kara remains "Chief of Staff", Jarvis remains "CTO / System Intelligence", Sauce Sensei remains "Creative Director", Bastion remains "Security / Verification", and Pepper remains "Preparedness". The department lines on the December 4 character cards (for example Kara's "Scheduling & Logistics") are department labels, not replacements for those app roles.

## Chain of command

Decided Saturday, December 5, 2026 (America/New_York):

Cody (Lil Wiznap, commander and owner) > Margaret (CEO) > Kara (Chief of Staff / main assistant) routes work to the crew.

Kara runs Cody's daily schedule, passes tasks along to the agents best suited for them, and escalates when needed up to CEO Margaret. The `Agent` type has no description or summary field, so this is documented here only. Kara's visible `role` string remains "Chief of Staff".

## Official crew cards (Cody, Dec 4 2026)

Cody sent eight finished "Cosmic Mothership AI Agent Crew" character cards on December 4, 2026 (America/New_York). Shared header on the seven agent cards: "COSMIC MOTHERSHIP / AI AGENT CREW" and "THE DOJO • THE CREW • THE MISSION". The Lil Wiznap card uses a different layout and is titled "COSMIC MOTHERSHIP AI AGENT CREW".

Role bullets, voice profiles, and activation phrases below are transcribed from the cards. Mid-dots (•) follow the cards. The department line under each name is a department label; it does not replace the app `role` string.

Local copies (not in the repo): `/workspace/crew-image-hunt/cody-cards/`.

### 1. Bastion — `bastion.png`

- Card title: Bastion
- Department label: Security & Defense
- Role:
  - Security • Asset Protection
  - Threat Detection
  - Access Control
  - Emergency Response
- Voice profile:
  - Deep • Disciplined
  - Controlled • Military-Style
  - Protective
- Activation: "Hey Bastion"

### 2. Margaret — `margaret.png`

- Card title: Margaret
- Department label: CEO / Operations
- Role:
  - Leadership • Decisions
  - Overall Strategy
  - Crisis Management
  - Resource Control
- Voice profile:
  - Confident • Crisp
  - Authoritative
  - Black American Female
- Activation: "Hey Margaret"

### 3. Casanova — `casanova.png`

New agent, not previously in the roster.

- Card title: Casanova
- Department label: Communications & Relations
- Role:
  - People • Networking
  - Negotiation • Partnerships
  - Influence • Opportunities
  - Client Relations
- Voice profile:
  - Smooth Italian-Influenced
  - Charismatic • Expressive
  - Persuasive
- Activation: "Hey Casanova"

### 4. Sauce Sensei — `sauce-sensei.png`

This card shows the bucket-hat / dragon-jacket / headphones look, which is an alternate. The official on-screen look is the earlier robe-and-glasses still. See [Sauce Sensei looks](#sauce-sensei-looks). On this card the department line sits under Role, not under the name. App role stays "Creative Director"; "Aesthetics & Media" is a department label.

- Card title: Sauce Sensei
- Department label: Aesthetics & Media
  - Visuals • UI/UX Design
  - Branding • Album Art
  - Video • Motion • Style
  - Creative Direction
- Voice profile:
  - Japanese-Influenced
  - Smooth • Confident
  - Creative • Tokyo Drift Vibe
- Activation: "Hey Sauce Sensei"

### 5. Pepper — `pepper.png`

- Card title: Pepper
- Department label: Preparedness & Survival
- Role:
  - Survival Training
  - Off-Grid Living
  - Prepping • Fieldcraft
  - Gear & Resource Readiness
- Voice profile:
  - Rugged Southern Female
  - Country • Experienced
  - Practical • Direct
- Activation: "Hey Pepper"

### 6. Kara — `kara.png`

App role (unchanged): Chief of Staff. "Scheduling & Logistics" on this card is a department label. Kara is the main assistant: she runs Cody's daily schedule, routes tasks to the agents best suited for them, and escalates when needed up to CEO Margaret. See [Chain of command](#chain-of-command).

- Card title: Kara
- Department label: Scheduling & Logistics
- Role:
  - Scheduling • Planning
  - Calendar • Reminders
  - Project Tracking
  - Team Coordination
- Voice profile:
  - Warm • Clear
  - Energetic • Organized
  - Reassuring
- Activation: "Hey Kara"

### 7. Jarvis — `jarvis.png`

- Card title: Jarvis
- Department label: Technical Systems
- Role:
  - Systems • Infrastructure
  - Security • Integrations
  - Troubleshooting
  - Advanced Builds
- Voice profile:
  - Deep British Male
  - Precise • Sophisticated
  - Technical
- Activation: "Hey Jarvis"

### 8. Lil Wiznap / Cody Trangle — `lil-wiznap.png`

Commander card, not an AI agent. Not added to `AGENTS`.

- Card title: Lil Wiznap
- Name line: Cody Trangle
- Department label: Artist • Creative Director • Builder
- Role on the Mothership:
  - Music Production & Release
  - Creative Direction & Visuals
  - Project & Brand Development
  - Builds, Tech & Field Operations
  - Strategy, Survival & Self-Reliance
  - Unified Vision & Final Approval
- Voice profile:
  - Raw • Real • Focused • Creative
  - Pittsburgh Edge
- Activation: "Hey Wiz" or "Hey Cody"
- Core capabilities (also on the card):
  - Music / A&R / Artist Ops
  - AI & Tech Integration
  - Creative Media & Design
  - Construction / Painting / Contracting
  - Survival & Preparedness
  - Financial Strategy & Recovery
  - Operations & Team Leadership
- Quote on the card: "We Don't Just Paint — We Elevate."

## Sauce Sensei looks

Decided Saturday, December 5, 2026 (America/New_York): Cody prefers the original. The official on-screen look is the younger man in a gold embroidered robe with round glasses (`sauce-sensei-portrait.webp`), first confirmed from the ChatGPT-site stills on December 4.

The December 4 character card (`sauce-sensei.png`) — a man in a black bucket hat with a dragon jacket and headphones — is an alternate, not the on-screen look.

Do **not** use the older, bald, bearded "SauceSensei character design sheet" version that also appears in the ChatGPT library. That sheet remains a rejected alternative, not a locked portrait.

## Earlier ChatGPT-site stills

Source of the earlier confirmed stills: Cody's ChatGPT site, `utc-os-app.tranglec.chatgpt.site/agents/`. Filenames: `margaret-portrait.webp`, `kara-portrait.webp`, `jarvis-portrait.webp`, `sauce-sensei-portrait.webp`.

Those stills are not discarded. For Sauce Sensei, the ChatGPT-site still is the official on-screen look; the later character card is an alternate. The official cards remain the complete crew set (including confirmed Bastion and Pepper, new agent Casanova, and the commander card).

## Image files are not in this repo

The portrait files and the official character cards are not committed. This repository is public, so putting the images on `experimental/mothership-v2` would publish them.

Local copies, for work on this machine only, are in:

- `/workspace/crew-image-hunt/cody-cards/` — official cards from December 4, 2026: `bastion.png`, `margaret.png`, `casanova.png`, `sauce-sensei.png`, `pepper.png`, `kara.png`, `jarvis.png`, and `lil-wiznap.png`.
- `/home/box/Downloads` — earlier stills including `margaret-portrait.webp`, `kara-portrait.webp`, `jarvis-portrait.webp`, and `sauce-sensei-portrait.webp`, plus ChatGPT-library exports such as `Jarvis: The System Core.png` and the rejected `SauceSensei character design sheet.png`.
- `/workspace/crew-image-hunt/chatgpt/` — working copies from the same earlier hunt (`margaret.jpg`, `kara.jpg`, `jarvis.jpg`, `jarvis-system-core.jpg`, `sauce-sensei.jpg`, and the rejected `sauce-sensei-sheet.jpg`).

Wire the confirmed files into the app only after Cody decides they can be public, or after they live behind a private asset path.
