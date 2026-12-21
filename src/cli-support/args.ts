import { parseGateOptions, type GateOptions } from "../engine/gate";

export interface CliArgs {
  target: string;
  json: boolean;
  all: boolean;
  gate: GateOptions;
  /** A second website to compare against, e.g. the live site. */
  compareTo?: string;
}

export const USAGE = `Usage: npm run audit -- <website> [options]

Options:
  --all                 also list the checks that passed
  --json                print the whole report as JSON
  --min-score <0-100>   exit 1 if the overall score is lower
  --fail-on <severity>  exit 1 if there's a problem this bad or worse (high, medium, low)
  --compare-to <site>   also audit this site (say, production) and compare
  --max-drop <points>   with --compare-to: how far the score may fall (default 0)

Exit codes: 0 fine, 1 failed a rule above, 2 bad usage, 3 couldn't audit the site.`;

const WITH_VALUE = new Set(["--min-score", "--fail-on", "--compare-to", "--max-drop"]);
const FLAGS = new Set(["--all", "--json", "--help"]);

/** Reads the command line. Returns an error message instead of throwing. */
export function parseArgs(argv: string[]): { args: CliArgs } | { error: string } | { help: true } {
  let target: string | undefined;
  let json = false;
  let all = false;
  const raw: Record<string, string> = {};

  for (let i = 0; i < argv.length; i++) {
    const [name, inline] = argv[i].startsWith("--") ? splitOnce(argv[i]) : [argv[i], undefined];
    if (name === "--help") return { help: true };
    if (FLAGS.has(name)) {
      if (inline !== undefined) return { error: `${name} doesn't take a value.` };
      if (name === "--json") json = true;
      if (name === "--all") all = true;
    } else if (WITH_VALUE.has(name)) {
      const value = inline ?? argv[++i];
      if (value === undefined || value.startsWith("--")) return { error: `${name} needs a value.` };
      raw[name] = value;
    } else if (name.startsWith("--")) {
      return { error: `Unknown option ${name}.` };
    } else if (target === undefined) {
      target = name;
    } else {
      return { error: `Only one website at a time (got "${target}" and "${name}").` };
    }
  }

  if (!target) return { error: "Give a website to audit." };
  const parsed = parseGateOptions({ minScore: raw["--min-score"], failOn: raw["--fail-on"], maxDrop: raw["--max-drop"] });
  if ("error" in parsed) return { error: parsed.error.replace(/^(min-score|fail-on|max-drop)/, "--$1") };
  if (raw["--max-drop"] !== undefined && raw["--compare-to"] === undefined) {
    return { error: "--max-drop only means something with --compare-to." };
  }
  return { args: { target, json, all, gate: parsed.options, compareTo: raw["--compare-to"] } };
}

function splitOnce(arg: string): [string, string | undefined] {
  const at = arg.indexOf("=");
  return at === -1 ? [arg, undefined] : [arg.slice(0, at), arg.slice(at + 1)];
}
