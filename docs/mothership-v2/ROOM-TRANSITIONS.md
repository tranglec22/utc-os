# Room and page transitions

Recorded Friday, December 4, 2026 (America/New_York).
This is the motion spec for the experimental mothership app. It is not wired into the live `main` shell.

The goal is cinematic but calm: moving between departments should feel like walking a corridor and passing through a door on the year-3000 bridge, not like a sudden webpage swap and not like a flashy game cutscene.

Color, glow, and easing tokens come from [`DESIGN-ANCHOR.md`](./DESIGN-ANCHOR.md).

## Two speeds

| Kind | When | Duration | Notes |
|------|------|----------|--------|
| Room change | One department to another (for example Command Center → Survival Academy) | **400–700 ms**. Default **480 ms**. Longest door / iris **700 ms**. | Use the corridor / door language below. |
| In-room page or tab | Tabs, sub-pages, or filters inside the same department | **about 150 ms** (`--ms-motion-fast`) | No doors. A short glass fade or shared-element move only. |

Shared easing: `--ms-ease: cubic-bezier(0.22, 1, 0.36, 1)`.

Do not stack a room transition on top of an in-room one. If the department does not change, use the fast path only.

## Corridor / door language (room changes)

Use one primary motion, plus a brief light-temperature shift. Do not play all of these at once.

1. **Gold seam wipe** (default between most rooms)  
   A thin antique-gold line (`--ms-gold`, `--ms-gold-line`) draws across the seam, then the next room is revealed behind it. The line is a GPU `scaleX` or `translateX` of a 2px overlay, not a layout width animation.

2. **Iris or blast-door split** (entering or leaving Command Center, or opening a secured room such as Vault or Security)  
   Two dark metal panels (`--ms-obsidian`, `--ms-metal`) part left and right, or an iris opens around the AXION sphere. Panels move with `transform: translateX` / `scale`. Gold edge highlights ride the leading seam.

3. **Glass panel slide** (sibling rooms on the same deck, for example Jukebox → Mastering)  
   A holographic glass sheet (`--ms-glass`) slides on `translateX` + `opacity`. Feels like a side door off the same corridor.

4. **Light-temperature shift** (always, briefly, with any of the above)  
   A full-screen color overlay, very low opacity, fades from the current room’s warmth to the next (gold-warm on Command, cooler violet on Second Brain, magenta-gold on the music deck, cooler tactical on UP2CODE / Job Radar). This is only an `opacity` crossfade of a `position: fixed` layer. It must not re-paint the whole tree.

Idle motion (sphere pulse, viewport glow) uses `--ms-motion-ambient` (6s) and pauses during a room change so the two do not fight.

## Shared-element morph

When an element exists in both rooms, morph it instead of fading it out and back in.

The important case is the **AXION sphere**: on the Command Center it sits in the middle of the console; in other rooms it can live as a small persistent jewel in the chrome. Use a shared transition name (for example `view-transition-name: axion-sphere`) so the gold sphere travels across the corridor.

Other good candidates, when both sides have them: the world-switch coin, an agent hologram that is the subject of the destination room.

Do not morph the mini music player; it must not move or remount. See below.

## Persistent mini music player

Section 49 of the rebuild spec requires that navigation does not interrupt audio playback.

Rules:

- The player lives in the root shell, not in a page. Route changes must not unmount it.
- It keeps its own state (track, time, volume, play / pause).
- It is excluded from view transitions (`view-transition-name: ms-mini-player` with group animation disabled, or it sits outside the transitioning layer).
- During a room change it stays visible and on top. No fade, no door covering it, no re-init.
- An automated test should visit at least two rooms while a playback flag is set and assert the same player instance (or the same currentTime / paused state) is still there.

Until the music deck is built, the player can be an honest empty shell. The remount rule still applies.

## Reduced motion

If `prefers-reduced-motion: reduce` is set, do not play wipes, doors, irises, or morphs. Use a simple opacity fade of **150 ms** (or no motion at all). Keep the light-temperature change instantaneous or skipped. The mini player still must not remount.

## Samsung Fold performance

These animations have to stay smooth on a Galaxy Z Fold (cover ~360–400px, unfolded ~700–900px, and DeX).

- Animate only `transform` and `opacity` (and View Transition snapshots, which are already composited).
- No width, height, top, left, margin, or grid-template animations.
- No `blur()` or heavy `box-shadow` animation during the transition; static glow is fine, animating blur is not.
- No layout-reading loops (`getBoundingClientRect` on every frame).
- Overlays are `position: fixed`, `will-change: transform` only while the transition is running, then cleared.
- Keep the backdrop image still during the transition; do not scale the full 1792px still on every frame if a snapshot can stand in.
- Honor battery and data: no continuous ambient animation when `prefers-reduced-motion` is on, and pause ambient motion in background tabs.

## Implementation approach (coming Next.js app)

Preferred path:

1. **View Transitions API** (`document.startViewTransition`) for the routing change, with named elements for the AXION sphere and any other shared morphs.
2. **CSS overlays in the persistent root layout** for the gold seam, blast doors, and light-temperature veil. The root layout also hosts the mini player so App Router page swaps cannot remount it.
3. **Fallback** when `document.startViewTransition` is missing (older Android WebViews): run the same overlay sequence with CSS classes and `transitionend`, then swap the view. This can be a small custom helper. Framer Motion is an acceptable fallback if it stays on transforms and opacity, but it is not required if the CSS fallback already matches this spec.
4. A custom `<RoomLink>` (or equivalent) decides room-change vs in-room vs reduced-motion before navigating.

Do not ship a transition that fakes a finished route before the next room is actually rendered. If the next room is “Not built yet,” still play the door, then show that honest empty state.

## Acceptance checks

- Room change lasts 400–700 ms and uses the ease curve.
- In-room tab change is about 150 ms and does not play doors.
- `prefers-reduced-motion: reduce` yields a short fade only.
- The mini player does not remount or reset mid-navigation (section 49).
- Only GPU-friendly properties are animated.
- Connection and “built vs not built” labels are never implied by the animation itself.
