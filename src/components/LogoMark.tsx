/**
 * The SiteScope mark: a hexagon drawn as a score gauge. The teal arc is the
 * score, the coral dot is the marker where it stops. Colours are props because
 * the share images are drawn by a renderer that doesn't know our CSS variables.
 * The geometry matches the icon files in src/app and docs/logo.svg.
 */
export function LogoMark({
  size = 24,
  track = "var(--line)",
  accent = "var(--accent)",
  coral = "var(--coral)",
  strokeWidth = 2.6,
}: {
  size?: number;
  track?: string;
  accent?: string;
  coral?: string;
  strokeWidth?: number;
}) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 2L20.66 7V17L12 22L3.34 17V7Z" fill="none" stroke={track} strokeWidth={strokeWidth} strokeLinejoin="round" />
      <path
        d="M12 22L3.34 17V7L12 2L20.66 7"
        fill="none"
        stroke={accent}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="20.66" cy="7" r="2.5" fill={coral} />
    </svg>
  );
}
