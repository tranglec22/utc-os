/**
 * Room transition layers. Everything here animates with transform and
 * opacity only. Static textures (brushed metal, bevel, shadow) never animate.
 */
export function TransitionOverlay() {
  return (
    <div className="transition-layer" aria-hidden="true">
      <div className="temp-veil" />

      {/* Blast doors */}
      <div className="door-bloom" />
      <div className="door left">
        <span className="door-metal" />
        <span className="door-panel-lines" />
        <span className="door-edge-glow" />
        <span className="door-seam-gold" />
      </div>
      <div className="door right">
        <span className="door-metal" />
        <span className="door-panel-lines" />
        <span className="door-edge-glow" />
        <span className="door-seam-gold" />
      </div>
      <div className="door-crest">
        <svg viewBox="0 0 120 120">
          <circle cx="60" cy="60" r="52" className="crest-ring" />
          <circle cx="60" cy="60" r="44" className="crest-ring thin" />
          <path className="crest-mark" d="M60 26 L70 50 L94 54 L76 70 L80 94 L60 82 L40 94 L44 70 L26 54 L50 50 Z" />
          <circle cx="60" cy="60" r="8" className="crest-core" />
        </svg>
      </div>

      {/* Gold seam wipe */}
      <div className="wipe-trail" />
      <div className="gold-wipe">
        <span className="wipe-core" />
      </div>

      {/* Glass panel slide */}
      <div className="glass-sheet">
        <span className="glass-sheen" />
        <span className="glass-edge" />
      </div>

      <div className="fade-veil" />
    </div>
  );
}
