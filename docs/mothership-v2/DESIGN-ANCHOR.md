# Year-3000 Mothership design anchor

Recorded Friday, December 4, 2026 (America/New_York).
These tokens are a starting proposal only. They are not wired into the live app.

## Visual anchor

Cody's reference is a wide spacecraft bridge:

- A central antique-gold console for AXION.
- A ring of translucent purple agent holograms around the console.
- The Pittsburgh skyline at dusk, seen through a curved viewport.
- A music library data wall on the left.
- An obsidian floor traced with gold circuit lines.

The feeling is high-end, expensive, and calm: deep electric purple and ultraviolet on near-black obsidian, antique gold seams and circuitry, brushed metal, cinematic lighting, holographic glass panels, and slow, purposeful motion.

Every department is a room off this main bridge. Each room keeps the same purple-gold language and changes only its lighting temperature (for example, warmer gold on the Command deck, cooler violet in Second Brain, slightly magenta-gold on the music deck, cooler tactical light on UP2CODE / Job Radar).

**Reference image status: pending.** The still file was not on the machine that wrote this note, so the colors below come from Cody's written description, not from sampled pixels. When the image is available, lock it in the repo (do not replace it with a generated stand-in) and adjust these tokens to match.

Existing app icons in `icons/` stay. Agent portraits are not in this repo yet and must be identity-locked once found. Do not invent new portraits.

## Starter tokens

Proposed CSS variables for the rebuild. Names are prefixed `--ms-` so they can live beside the current shell tokens without overwriting them.

```css
:root {
  /* Surfaces — near-black obsidian */
  --ms-obsidian: #07040c;
  --ms-obsidian-deep: #030208;
  --ms-obsidian-elevated: #120a1c;
  --ms-panel: rgba(16, 10, 28, 0.78);

  /* Deep electric purple + ultraviolet */
  --ms-purple: #6b2cff;
  --ms-purple-deep: #2a0b62;
  --ms-ultraviolet: #b026ff;
  --ms-uv-soft: #c77dff;

  /* Antique gold seams and circuitry */
  --ms-gold: #c9a44c;
  --ms-gold-bright: #e8c76a;
  --ms-gold-dim: #8a6f2a;
  --ms-gold-line: rgba(201, 164, 76, 0.55);

  /* Brushed metal */
  --ms-metal: #9a9aa6;
  --ms-metal-bright: #d0d0d8;

  /* Holographic glass */
  --ms-glass: rgba(28, 16, 52, 0.42);
  --ms-glass-border: rgba(176, 38, 255, 0.28);
  --ms-glass-blur: 18px;

  /* Glow */
  --ms-glow-purple: 0 0 36px rgba(107, 44, 255, 0.45);
  --ms-glow-gold: 0 0 28px rgba(201, 164, 76, 0.35);
  --ms-glow-uv: 0 0 48px rgba(176, 38, 255, 0.28);

  /* Pittsburgh dusk, for viewport glass only */
  --ms-dusk-amber: #e07a3d;
  --ms-dusk-horizon: #c45a2a;
  --ms-dusk-sky: #1a1030;

  /* Type */
  --ms-text: #f4f0e6;
  --ms-text-muted: #a9a197;

  /* Motion — slow and calm. Honor prefers-reduced-motion. */
  --ms-motion-fast: 180ms;
  --ms-motion-medium: 400ms;
  --ms-motion-slow: 800ms;
  --ms-motion-ambient: 6s;
  --ms-ease: cubic-bezier(0.22, 1, 0.36, 1);

  /* Spacing */
  --ms-space-1: 4px;
  --ms-space-2: 8px;
  --ms-space-3: 12px;
  --ms-space-4: 16px;
  --ms-space-5: 24px;
  --ms-space-6: 32px;
  --ms-space-7: 48px;
  --ms-space-8: 64px;

  /* Samsung Fold first: cover (folded), inner screen, then DeX */
  --ms-bp-cover-max: 430px;
  --ms-bp-unfolded-min: 700px;
  --ms-bp-dex-min: 1024px;
}
```

Suggested use:

- Cover (`max-width: 430px`): one column, large touch targets, bottom nav.
- Unfolded (`min-width: 700px`): bridge layout, rooms can sit beside the nav.
- DeX (`min-width: 1024px`): wider command vessel, still the same tokens.

Room lighting can be a local override of `--ms-gold` / `--ms-purple` warmth only, never a new palette.
