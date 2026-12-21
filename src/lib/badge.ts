import type { AuditRecord } from "@/db";
import { toneFor, type Tone } from "./report";

const FILL: Record<Tone, string> = {
  good: "#34d399",
  ok: "#fbbf24",
  poor: "#f87171",
  none: "#8b9cb1",
};

const escapeXml = (text: string) =>
  text.replace(/[<>&"']/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;", "'": "&apos;" })[c]!);

/** A rough text width at 11px, good enough to size the badge without a font engine. */
function textWidth(text: string): number {
  let width = 0;
  for (const ch of text) {
    if ("il.,:;'!|1 ".includes(ch)) width += 3.4;
    else if ("mwMW".includes(ch)) width += 9.6;
    else if (/[A-Z0-9]/.test(ch)) width += 7.2;
    else width += 6.3;
  }
  return Math.ceil(width);
}

export interface Badge {
  label: string;
  value: string;
  tone: Tone;
}

/** A small flat badge, like the ones on GitHub READMEs. */
export function badgeSvg({ label, value, tone }: Badge): string {
  const pad = 10;
  const leftW = textWidth(label) + pad * 2;
  const rightW = textWidth(value) + pad * 2;
  const width = leftW + rightW;
  const l = escapeXml(label);
  const v = escapeXml(value);
  const description = `${l}: ${v}`;

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="20" viewBox="0 0 ${width} 20" role="img" aria-label="${description}">`,
    `<title>${description}</title>`,
    `<clipPath id="r"><rect width="${width}" height="20" rx="3"/></clipPath>`,
    `<g clip-path="url(#r)">`,
    `<rect width="${leftW}" height="20" fill="#101720"/>`,
    `<rect x="${leftW}" width="${rightW}" height="20" fill="${FILL[tone]}"/>`,
    `</g>`,
    `<g font-family="Verdana,DejaVu Sans,sans-serif" font-size="11" text-anchor="middle">`,
    `<text x="${leftW / 2}" y="14" fill="#e8eef5">${l}</text>`,
    `<text x="${leftW + rightW / 2}" y="14" fill="#0a0e13" font-weight="700">${v}</text>`,
    `</g>`,
    `</svg>`,
  ].join("");
}

/** What the badge for a stored audit says. Anything unknown gets a plain grey one. */
export function badgeFor(record: AuditRecord | null): Badge {
  if (!record) return { label: "SiteScope", value: "not found", tone: "none" };
  if (record.status === "done" && record.scores) {
    const overall = Math.round(Number(record.scores.overall));
    return { label: "SiteScope", value: `${overall}/100`, tone: toneFor(overall) };
  }
  if (record.status === "failed") return { label: "SiteScope", value: "unavailable", tone: "none" };
  return { label: "SiteScope", value: "checking", tone: "none" };
}
