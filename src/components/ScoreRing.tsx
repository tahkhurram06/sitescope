import { toneFor } from "@/lib/report";
import { TONE_STROKE, TONE_TEXT } from "./tone";

interface Props {
  /** 0 to 100, or null when the thing wasn't tested. */
  value: number | null;
  size: number;
  stroke: number;
  /** The text under the number, e.g. "out of 100". */
  caption?: string;
  className?: string;
}

/** A circular score gauge, drawn as SVG so it works with no JavaScript. */
export default function ScoreRing({ value, size, stroke, caption, className = "" }: Props) {
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const tone = toneFor(value);
  const filled = value === null ? 0 : (circumference * value) / 100;
  const big = size >= 120;

  return (
    <div
      className={`relative inline-flex shrink-0 items-center justify-center ${className}`}
      style={{ width: size, height: size }}
      role="img"
      aria-label={value === null ? "Not tested" : `Score ${value} out of 100`}
    >
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90" aria-hidden="true">
        <circle cx={size / 2} cy={size / 2} r={radius} fill="none" strokeWidth={stroke} className="stroke-line" />
        {value !== null && (
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            strokeWidth={stroke}
            strokeLinecap="round"
            strokeDasharray={`${filled} ${circumference}`}
            className={`ring-arc ${TONE_STROKE[tone]}`}
            style={{ ["--ring-full" as string]: `${filled}` }}
          />
        )}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className={`font-bold leading-none tabular-nums ${TONE_TEXT[tone]} ${big ? "text-5xl" : "text-xl"}`}>
          {value === null ? "n/a" : value}
        </span>
        {caption && <span className="mt-1 text-xs text-muted">{caption}</span>}
      </div>
    </div>
  );
}
