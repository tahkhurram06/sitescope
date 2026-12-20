import type { Category, Issue, Severity } from "../types";

/** Builds an issue with the id and category filled in. */
export function make(
  checkId: string,
  category: Category,
  severity: Severity,
  title: string,
  explain: string,
  extra: { fix?: string; details?: string } = {},
): Issue {
  return { checkId, category, severity, title, explain, ...extra };
}

/** Text with runs of whitespace collapsed, for measuring and showing. */
export function tidy(text: string | undefined): string {
  return (text ?? "").replace(/\s+/g, " ").trim();
}

export function clip(text: string, max = 120): string {
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}
