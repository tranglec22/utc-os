# Year-3000 Mothership design anchor

Updated Friday, December 4, 2026 (America/New_York).
Tokens below are for the experimental rebuild. They are not wired into the live `main` shell.

## Visual anchor

Locked reference (Cody's art): [`reference/bridge-anchor.jpg`](./reference/bridge-anchor.jpg)

The still is a wide spacecraft bridge:

- A curved panoramic viewport with the Pittsburgh skyline at purple dusk.
- Translucent purple circuit-line agent holograms standing along the glass.
- A round obsidian console at center, with antique-gold concentric rings and a glowing gold sphere (AXION).
- A purple and gold data wall with a gold crest on the left.
- A dark leather command chair in the foreground.
- Purple light strips tracing the seams.
- Console bezels in brushed dark metal, not bright silver.

The feeling is high-end, expensive, and calm. Every department is a room off this main bridge. Each room keeps the same purple-gold language and changes only its lighting temperature (warmer gold on the Command deck, cooler violet in Second Brain, slightly magenta-gold on the music deck, cooler tactical light on UP2CODE / Job Radar).

Existing app icons in `/icons/` stay. Agent portraits are not in this repo yet and must be identity-locked once found. Do not invent new portraits; use initials and silhouettes until then.

Room-change motion is specified in [`ROOM-TRANSITIONS.md`](./ROOM-TRANSITIONS.md).

## How the colors were taken

Sampled with Python/Pillow from `reference/bridge-anchor.jpg` (1792×1008) on December 4, 2026. Thin features (gold rings, light strips, holograms) used only pixels that matched a hue/saturation filter, then median and percentile values, so surrounding black would not wash them out. Values marked **sampled** are those measurements. Values marked **derived** are transparency or glow built from a sampled hex. Values marked **chosen** were not in the picture (type color, spacing, motion, breakpoints, or a readability adjustment).

The earlier draft tokens came from a written description only. Several were wrong once the picture was measured: the dusk is mauve, not amber; the metal is dark gunmetal, not silver; the gold is a warmer antique bronze; the electric purple is deeper than a pure neon violet.

## Starter tokens

Names stay prefixed `--ms-` so they can live beside the current shell tokens.

```css
:root {
  /* Surfaces — near-black obsidian (sampled) */
  --ms-obsidian: #0a070d;           /* sampled: command chair */
  --ms-obsidian-deep: #050309;      /* sampled: frame corners */
  --ms-obsidian-elevated: #140f18;  /* sampled: floor around the console */
  --ms-panel: rgba(28, 18, 36, 0.78); /* derived from data-wall #1c1224 */
  --ms-leather: #140f1a;            /* sampled: chair midtone */

  /* Deep electric purple + ultraviolet (sampled) */
  --ms-purple: #8452cb;             /* sampled: p75 of left light-strip pixels */
  --ms-purple-deep: #2f1d51;        /* sampled: p10 of floor-strip pixels */
  --ms-ultraviolet: #933aee;        /* sampled: most saturated purple pixel */
  --ms-uv-soft: #8d62a7;            /* sampled: p90 of bright hologram UV */
  --ms-hologram: #54426f;           /* sampled: median hologram body */
  --ms-hologram-glow: #6e4c89;      /* sampled: median bright hologram UV */

  /* Antique gold seams, rings, and AXION sphere (sampled) */
  --ms-gold: #c09465;               /* sampled: p75 of console ring pixels */
  --ms-gold-bright: #e9c188;        /* sampled: median bright sphere pixels */
  --ms-gold-dim: #966f4a;           /* sampled: median console ring pixels */
  --ms-gold-highlight: #fff2aa;     /* sampled: p90 sphere highlight (use sparingly) */
  --ms-gold-line: rgba(192, 148, 101, 0.55); /* derived from --ms-gold */

  /* Brushed metal — the picture is dark gunmetal, not chrome (sampled) */
  --ms-metal: #40383c;              /* sampled: median right-hand bezels */
  --ms-metal-bright: #74606c;       /* sampled: p90 bezels */

  /* Holographic glass (derived) */
  --ms-glass: rgba(28, 18, 52, 0.42);
  --ms-glass-border: rgba(147, 58, 238, 0.28);
  --ms-glass-blur: 18px;

  /* Glow (derived from sampled gold / purple) */
  --ms-glow-purple: 0 0 36px rgba(132, 82, 203, 0.45);
  --ms-glow-gold: 0 0 28px rgba(233, 193, 136, 0.4);
  --ms-glow-uv: 0 0 48px rgba(147, 58, 238, 0.28);

  /* Pittsburgh dusk through the viewport (sampled). Not an amber sunset. */
  --ms-dusk-sky-top: #6a537a;       /* sampled: sky band average, top of window */
  --ms-dusk-sky: #9a749a;           /* sampled: mid-sky band average */
  --ms-dusk-horizon: #916f90;       /* sampled: skyline haze band average */
  --ms-dusk-water: #4a3e65;         /* sampled: river band average */
  --ms-dusk-light: #e7b9b4;         /* sampled: average warm city-window pixels */

  /* Type (chosen — no light typography in the still; ivory for contrast) */
  --ms-text: #f4f0e6;
  --ms-text-muted: #a9a197;

  /* Motion — slow and calm. Honor prefers-reduced-motion.
     Room-to-room and in-room timings: see ROOM-TRANSITIONS.md. */
  --ms-motion-fast: 150ms;          /* in-room page / tab changes */
  --ms-motion-medium: 480ms;        /* default room-to-room (400–700ms range) */
  --ms-motion-slow: 700ms;          /* longest door / iris room change */
  --ms-motion-ambient: 6s;          /* idle glow, sphere pulse */
  --ms-ease: cubic-bezier(0.22, 1, 0.36, 1);

  /* Spacing (chosen) */
  --ms-space-1: 4px;
  --ms-space-2: 8px;
  --ms-space-3: 12px;
  --ms-space-4: 16px;
  --ms-space-5: 24px;
  --ms-space-6: 32px;
  --ms-space-7: 48px;
  --ms-space-8: 64px;

  /* Samsung Fold first: cover (folded), inner screen, then DeX (chosen) */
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
