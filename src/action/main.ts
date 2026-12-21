import { appendFileSync } from "node:fs";
import { audit, createPageSpeedRunner } from "../engine";
import { input } from "./github";
import { runAction } from "./run";

const key = input(process.env, "pagespeed-api-key");
const pagespeed = key ? createPageSpeedRunner({ apiKey: key }) : undefined;

runAction(process.env, {
  audit: (url) => audit(url, { pagespeed }),
  append: (file, text) => appendFileSync(file, text),
  print: (line) => process.stdout.write(`${line}\n`),
}).then(
  (code) => {
    process.exitCode = code;
  },
  (error: unknown) => {
    // Never print the error object: it could carry the API key from a request.
    process.stdout.write(`::error title=SiteScope::Unexpected error: ${error instanceof Error ? error.name : "unknown"}\n`);
    process.exitCode = 1;
  },
);
