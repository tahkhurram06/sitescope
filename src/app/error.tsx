"use client";

import Link from "next/link";

/** Shown when a page crashes. The details stay in the server log, matched by the digest. */
export default function ErrorPage({ error, retry }: { error: unknown; retry: () => void }) {
  const digest = error instanceof Error ? (error as Error & { digest?: string }).digest : undefined;
  return (
    <main className="mx-auto max-w-xl px-5 py-24 text-center" role="alert">
      <p className="font-mono text-sm text-poor">Something broke</p>
      <h1 className="mt-2 text-3xl font-bold tracking-tight">That didn&apos;t work</h1>
      <p className="mt-3 text-muted">It&apos;s on our side, not yours. Trying again often fixes it.</p>
      <div className="mt-8 flex flex-wrap justify-center gap-3">
        <button
          type="button"
          onClick={() => retry()}
          className="rounded-xl bg-accent px-6 py-3 font-semibold text-bg transition hover:brightness-110"
        >
          Try again
        </button>
        <Link href="/" className="rounded-xl border border-line px-6 py-3 font-medium transition hover:border-accent">
          Back to the start
        </Link>
      </div>
      {digest && <p className="mt-6 font-mono text-xs text-muted">Reference: {digest}</p>}
    </main>
  );
}
