/**
 * The few GitHub Actions conventions this needs, written out directly rather
 * than pulling in a library. Everything printed here can contain text that came
 * from the website being audited, so it's escaped: a page must not be able to
 * add workflow commands to the log or markdown to the summary.
 */

/** How a workflow command wants its message written. */
export function escapeData(text: string): string {
  return text.replace(/%/g, "%25").replace(/\r/g, "%0D").replace(/\n/g, "%0A");
}

export function escapeProperty(text: string): string {
  return escapeData(text).replace(/:/g, "%3A").replace(/,/g, "%2C");
}

export type Level = "error" | "warning" | "notice";

export function annotation(level: Level, title: string, message: string): string {
  return `::${level} title=${escapeProperty(title)}::${escapeData(message)}`;
}

/** A line for the log. A line starting with :: would be read as a command, so it's defused. */
export function logLine(text: string): string {
  return text.replace(/\r?\n/g, " ").replace(/^(\s*)::/, "$1: :");
}

/** The value of a workflow input: GitHub passes `min-score` as INPUT_MIN-SCORE. */
export function input(env: Record<string, string | undefined>, name: string): string {
  return (env[`INPUT_${name.replace(/ /g, "_").toUpperCase()}`] ?? "").trim();
}

/** One line for the file GitHub reads outputs from. Values can't span lines. */
export function outputLine(name: string, value: string | number | boolean): string {
  const text = String(value);
  if (/[\r\n]/.test(text) || /[=\r\n]/.test(name)) throw new Error(`Can't write output ${name}: it has a line break.`);
  return `${name}=${text}\n`;
}

const ENTITY: Record<string, string> = { "<": "&lt;", ">": "&gt;", "&": "&amp;" };

/**
 * Text for a markdown table cell or sentence, with anything that has meaning in
 * markdown or HTML defused. Angle brackets and ampersands become entities (safe
 * in any renderer); the rest get a backslash.
 */
export function md(text: string): string {
  return text.replace(/\s+/g, " ").replace(/[\\`*_<>[\]|~#&]/g, (c) => ENTITY[c] ?? `\\${c}`);
}
