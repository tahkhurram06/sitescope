"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

const STAGES = [
  "Loading your page",
  "Checking security headers",
  "Reading your SEO tags",
  "Looking for robots.txt and a sitemap",
  "Running Google's speed test (this is the slow part)",
  "Putting your report together",
];

const GIVE_UP_MS = 5 * 60 * 1000;

/** Shown while an audit runs. Checks every 1.5 s, then reloads the page into the report. */
export default function AuditProgress({ id, host }: { id: string; host: string }) {
  const router = useRouter();
  const [seconds, setSeconds] = useState(0);

  useEffect(() => {
    const started = Date.now();
    let stopped = false;

    const tick = setInterval(() => setSeconds(Math.floor((Date.now() - started) / 1000)), 1000);
    const poll = setInterval(async () => {
      if (Date.now() - started > GIVE_UP_MS) {
        clearInterval(poll);
        router.refresh(); // the server will mark it failed
        return;
      }
      try {
        const response = await fetch(`/api/audits/${id}`, { cache: "no-store" });
        const data = (await response.json()) as { status?: string };
        if (!stopped && (data.status === "done" || data.status === "failed")) {
          stopped = true;
          clearInterval(poll);
          router.refresh();
        }
      } catch {
        // A hiccup in the connection: try again at the next tick.
      }
    }, 1500);

    return () => {
      stopped = true;
      clearInterval(tick);
      clearInterval(poll);
    };
  }, [id, router]);

  // Walk through the stages, but wait on the last-but-one until it's really done.
  const stage = Math.min(Math.floor(seconds / 4), STAGES.length - 2);

  return (
    <div className="mx-auto max-w-xl px-5 py-20 text-center" role="status" aria-live="polite">
      <p className="text-sm uppercase tracking-widest text-muted">Auditing</p>
      <h1 className="mt-2 break-all text-3xl font-bold tracking-tight sm:text-4xl">{host}</h1>
      <div className="relative mx-auto mt-8 h-1.5 w-full max-w-sm overflow-hidden rounded-full bg-line sweep" />
      <p className="mt-6 text-lg text-fg">{STAGES[stage]}…</p>
      <p className="mt-2 text-sm text-muted">
        {seconds < 8 ? "Usually takes about 30 seconds." : `${seconds} seconds so far. Almost there.`}
      </p>
    </div>
  );
}
