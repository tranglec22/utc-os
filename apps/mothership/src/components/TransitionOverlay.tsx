"use client";

export function TransitionOverlay() {
  return (
    <div className="transition-layer" aria-hidden="true">
      <div className="gold-wipe" />
      <div className="door left" />
      <div className="door right" />
      <div className="temp-veil" />
      <div className="fade-veil" />
    </div>
  );
}
