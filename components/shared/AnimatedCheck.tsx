/**
 * Success check drawn in by CSS (the stroke hooks and keyframes
 * live in globals.css) — the animated-icon feel of a drawn check
 * without shipping an animation file or a player library.
 * Decorative: the surrounding copy already says what happened.
 */
export function AnimatedCheck({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 52 52" className={className} aria-hidden="true">
      <circle
        className="anim-check-circle"
        cx="26"
        cy="26"
        r="24"
        fill="none"
        strokeWidth="3"
      />
      <path
        className="anim-check-mark"
        d="M14 27l8 8 16-16"
        fill="none"
        strokeWidth="4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
