import type { Severity } from "@/engine";
import type { Tone } from "@/lib/report";

/** Whole class names, so Tailwind can see them. */
export const TONE_TEXT: Record<Tone, string> = {
  good: "text-good",
  ok: "text-ok",
  poor: "text-poor",
  none: "text-muted",
};

export const TONE_STROKE: Record<Tone, string> = {
  good: "stroke-good",
  ok: "stroke-ok",
  poor: "stroke-poor",
  none: "stroke-muted",
};

export const SEVERITY_BADGE: Record<Exclude<Severity, "pass">, { label: string; className: string }> = {
  high: { label: "High", className: "border-poor/40 bg-poor/10 text-poor" },
  medium: { label: "Medium", className: "border-ok/40 bg-ok/10 text-ok" },
  low: { label: "Low", className: "border-line bg-surface-2 text-muted" },
};
