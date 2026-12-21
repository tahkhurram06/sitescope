import Link from "next/link";
import type { AuditReport } from "@/engine";
import {
  displayHost, gradeLabel, groupByCategory, headline, toneFor, topFixes,
  type RankedIssue,
} from "@/lib/report";
import { embedSnippets, shareLinks } from "@/lib/share";
import CopyLink from "./CopyLink";
import ScoreRing from "./ScoreRing";
import { SEVERITY_BADGE, TONE_TEXT } from "./tone";

const CTA_URL = "https://taha-khurram.vercel.app";

function Badge({ severity }: { severity: RankedIssue["severity"] }) {
  if (severity === "pass") return null;
  const badge = SEVERITY_BADGE[severity];
  return (
    <span className={`shrink-0 rounded-full border px-2.5 py-0.5 text-xs font-medium ${badge.className}`}>
      {badge.label}
    </span>
  );
}

function Gain({ points }: { points: number }) {
  if (points <= 0) return null;
  return <span className="shrink-0 font-mono text-xs text-good">+{points} pts</span>;
}

/** What a problem is, why it matters and how to fix it. */
function IssueBody({ issue }: { issue: RankedIssue }) {
  return (
    <div className="space-y-3 text-sm leading-relaxed">
      <p className="text-muted">{issue.explain}</p>
      {issue.fix && (
        <p>
          <span className="font-semibold text-accent">How to fix: </span>
          {issue.fix}
        </p>
      )}
      {issue.details && (
        <p className="break-words rounded-lg bg-bg px-3 py-2 font-mono text-xs text-muted">
          {issue.details}
        </p>
      )}
    </div>
  );
}

export default function Report({ report, id, origin }: { report: AuditReport; id: string; origin: string }) {
  const host = displayHost(report.url);
  const fixes = topFixes(report);
  const groups = groupByCategory(report);
  const problemCount = groups.reduce((n, g) => n + g.problems.length, 0);
  const passCount = groups.reduce((n, g) => n + g.passes.length, 0);
  const overall = report.scores.overall;
  const share = shareLinks({ url: `${origin}/audit/${id}`, host, score: overall });
  const embed = embedSnippets(origin, id, overall);
  const checkedOn = new Date(report.fetchedAt).toLocaleString("en", { dateStyle: "medium", timeStyle: "short" });

  return (
    <main className="mx-auto w-full max-w-5xl px-5 pb-20">
      {/* Summary */}
      <section className="rounded-3xl border border-line bg-surface p-6 sm:p-8" aria-labelledby="summary">
        <div className="flex flex-col items-center gap-6 text-center sm:flex-row sm:text-left">
          <ScoreRing value={overall} size={168} stroke={12} caption="out of 100" />
          <div className="min-w-0 flex-1">
            <p className="text-sm uppercase tracking-widest text-muted">Audit report</p>
            <h1 id="summary" className="mt-1 break-words text-3xl font-bold tracking-tight sm:text-4xl">
              {host}
            </h1>
            <p className={`mt-2 text-lg font-medium ${TONE_TEXT[toneFor(overall)]}`}>{gradeLabel(overall)}</p>
            <p className="mt-1 text-muted">{headline(overall, problemCount)}</p>
            <div className="mt-5 flex flex-wrap items-center justify-center gap-3 sm:justify-start">
              <CopyLink />
              <a
                href={report.url}
                target="_blank"
                rel="noopener noreferrer"
                className="rounded-lg border border-line px-4 py-2 text-sm text-muted transition hover:text-fg"
              >
                Open the site ↗
              </a>
            </div>
            <p className="mt-4 text-xs text-muted">
              Checked {checkedOn} · {passCount} checks passed · {problemCount} to fix
            </p>
          </div>
        </div>
      </section>

      {/* Scores */}
      <section className="mt-6" aria-label="Scores by area">
        <ul className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          {groups.map((g) => (
            <li key={g.category} className="rounded-2xl border border-line bg-surface p-4">
              <div className="flex flex-col items-start gap-3 sm:flex-row sm:items-center">
                <ScoreRing value={g.score} size={56} stroke={6} />
                <div className="min-w-0">
                  <p className="font-semibold">{g.label}</p>
                  <p className={`text-sm ${TONE_TEXT[toneFor(g.score)]}`}>{gradeLabel(g.score)}</p>
                </div>
              </div>
              <p className="mt-3 text-xs text-muted">
                {g.score === null
                  ? (report.pagespeedError ?? "The speed test didn't run.")
                  : g.problems.length
                    ? `${g.problems.length} to fix`
                    : "Nothing to fix"}
              </p>
            </li>
          ))}
        </ul>
      </section>

      {/* The three that matter most */}
      {fixes.length > 0 && (
        <section className="mt-10" aria-labelledby="top-fixes">
          <h2 id="top-fixes" className="text-2xl font-bold tracking-tight">
            Fix these first
          </h2>
          <p className="mt-1 text-muted">The biggest wins, in order.</p>
          <ol className="mt-5 space-y-4">
            {fixes.map((fix, i) => (
              <li key={fix.checkId} className="rounded-2xl border border-line bg-surface p-5 sm:p-6">
                <div className="flex items-start gap-4">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-accent/15 font-mono text-accent">
                    {i + 1}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                      <h3 className="text-lg font-semibold">{fix.title}</h3>
                      <Badge severity={fix.severity} />
                      <Gain points={fix.gain} />
                    </div>
                    <div className="mt-3">
                      <IssueBody issue={fix} />
                    </div>
                  </div>
                </div>
              </li>
            ))}
          </ol>
        </section>
      )}

      {/* Speed numbers */}
      {report.pagespeed && (
        <section className="mt-10" aria-labelledby="speed">
          <h2 id="speed" className="text-2xl font-bold tracking-tight">
            Speed on a phone
          </h2>
          <p className="mt-1 text-muted">Measured by Google&apos;s Lighthouse, on a mid-range phone and a slow connection.</p>
          <ul className="mt-5 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
            {report.pagespeed.metrics.map((m) => (
              <li key={m.label} className="rounded-2xl border border-line bg-surface p-4">
                <p className="text-xs text-muted">{m.label}</p>
                <p
                  className={`mt-1 text-2xl font-bold tabular-nums ${
                    m.rating === "good" ? "text-good" : m.rating === "needs-work" ? "text-ok" : "text-poor"
                  }`}
                >
                  {m.value}
                </p>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Everything, by area */}
      <section className="mt-10" aria-labelledby="all">
        <h2 id="all" className="text-2xl font-bold tracking-tight">
          Everything we found
        </h2>
        <div className="mt-5 space-y-8">
          {groups.map((g) => (
            <div key={g.category}>
              <h3 className="mb-3 flex items-baseline gap-3 text-lg font-semibold">
                {g.label}
                <span className={`text-sm font-normal ${TONE_TEXT[toneFor(g.score)]}`}>
                  {g.score === null ? "not tested" : `${g.score}/100`}
                </span>
              </h3>
              {g.problems.length === 0 && g.score !== null && (
                <p className="rounded-xl border border-line bg-surface px-4 py-3 text-sm text-muted">
                  Nothing to fix here.
                </p>
              )}
              <ul className="space-y-2">
                {g.problems.map((issue) => (
                  <li key={issue.checkId} className="rounded-xl border border-line bg-surface">
                    <details>
                      <summary className="flex cursor-pointer items-center gap-3 px-4 py-3.5">
                        <span className="chev text-muted transition-transform" aria-hidden="true">▸</span>
                        <span className="min-w-0 flex-1 font-medium">{issue.title}</span>
                        <Gain points={issue.gain} />
                        <Badge severity={issue.severity} />
                      </summary>
                      <div className="border-t border-line px-4 py-4 pl-10">
                        <IssueBody issue={issue} />
                      </div>
                    </details>
                  </li>
                ))}
              </ul>
              {g.passes.length > 0 && (
                <details className="mt-2 rounded-xl border border-line bg-surface/60">
                  <summary className="flex cursor-pointer items-center gap-3 px-4 py-3 text-sm text-muted">
                    <span className="chev transition-transform" aria-hidden="true">▸</span>
                    {g.passes.length} {g.passes.length === 1 ? "check" : "checks"} passed
                  </summary>
                  <ul className="space-y-2 border-t border-line px-4 py-3 text-sm">
                    {g.passes.map((p) => (
                      <li key={p.checkId} className="flex gap-2">
                        <span className="text-good" aria-hidden="true">✓</span>
                        <span>
                          {p.title}
                          {p.details && <span className="text-muted"> · {p.details}</span>}
                        </span>
                      </li>
                    ))}
                  </ul>
                </details>
              )}
            </div>
          ))}
        </div>
      </section>

      {/* Share and badge */}
      <section className="mt-12 grid gap-6 lg:grid-cols-2" aria-labelledby="share">
        <div className="min-w-0 rounded-3xl border border-line bg-surface p-6 sm:p-8">
          <h2 id="share" className="text-2xl font-bold tracking-tight">
            Share this report
          </h2>
          <p className="mt-2 text-muted">Send it to a client, a teammate or whoever runs the site.</p>
          <ul className="mt-5 flex flex-wrap gap-3">
            {[
              ["X", share.x],
              ["LinkedIn", share.linkedin],
              ["WhatsApp", share.whatsapp],
              ["Email", share.email],
            ].map(([name, href]) => (
              <li key={name}>
                <a
                  href={href}
                  target={name === "Email" ? undefined : "_blank"}
                  rel="noopener noreferrer"
                  className="inline-block rounded-lg border border-line px-4 py-2 text-sm font-medium transition hover:border-accent hover:text-accent"
                >
                  {name}
                </a>
              </li>
            ))}
            <li>
              <CopyLink />
            </li>
          </ul>
        </div>

        <div className="min-w-0 rounded-3xl border border-line bg-surface p-6 sm:p-8">
          <h2 className="text-2xl font-bold tracking-tight">Show your score</h2>
          <p className="mt-2 text-muted">Put this badge on your site or README. It links back to this report.</p>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={`/api/badge/${id}`} alt={`SiteScope score ${overall}/100`} height={20} className="mt-4 h-5" />
          <div className="mt-4 space-y-3">
            {[
              ["HTML", embed.html],
              ["Markdown", embed.markdown],
            ].map(([name, code]) => (
              <div key={name}>
                <div className="mb-1 flex items-center justify-between">
                  <span className="text-xs uppercase tracking-widest text-muted">{name}</span>
                  <CopyLink
                    text={code}
                    label="Copy"
                    copiedLabel="Copied"
                    className="rounded-md border border-line px-2.5 py-1 text-xs text-muted transition hover:border-accent hover:text-accent"
                  />
                </div>
                <code className="block overflow-x-auto whitespace-pre rounded-lg bg-bg px-3 py-2 font-mono text-xs text-muted">
                  {code}
                </code>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Call to action */}
      <section className="mt-12 rounded-3xl border border-accent/30 bg-gradient-to-br from-accent/10 to-coral/5 p-6 sm:p-8" aria-labelledby="cta">
        <h2 id="cta" className="text-2xl font-bold tracking-tight">
          Want these fixed?
        </h2>
        <p className="mt-2 max-w-2xl text-muted">
          I&apos;m Taha. I build and fix websites, and many items on a list like this are quick to
          sort out. Send me this report and I&apos;ll tell you what it would take.
        </p>
        <div className="mt-5 flex flex-wrap gap-3">
          <a
            href={CTA_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="rounded-xl bg-accent px-5 py-3 font-semibold text-bg transition hover:brightness-110"
          >
            Talk to Taha
          </a>
          <Link href="/" className="rounded-xl border border-line px-5 py-3 font-medium transition hover:border-accent">
            Audit another site
          </Link>
        </div>
      </section>

      <p className="mt-6 text-center text-xs text-muted" data-audit-id={id}>
        Scores are a guide, not a guarantee. Automated checks can&apos;t see everything.
      </p>
    </main>
  );
}
