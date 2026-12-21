"use client";

import "./globals.css";

/** The last resort, for when the page's own layout crashes. It has to bring its own <html>. */
export default function GlobalError({ retry }: { error: unknown; retry: () => void }) {
  return (
    <html lang="en">
      <body className="flex min-h-screen items-center justify-center px-5 font-sans">
        <main className="max-w-md text-center" role="alert">
          <h1 className="text-3xl font-bold tracking-tight">SiteScope hit a problem</h1>
          <p className="mt-3 text-muted">Please try again in a moment.</p>
          <button
            type="button"
            onClick={() => retry()}
            className="mt-8 rounded-xl bg-accent px-6 py-3 font-semibold text-bg"
          >
            Try again
          </button>
        </main>
      </body>
    </html>
  );
}
