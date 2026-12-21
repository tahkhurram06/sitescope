import Link from "next/link";

export default function NotFound() {
  return (
    <main className="mx-auto max-w-xl px-5 py-24 text-center">
      <p className="font-mono text-sm text-accent">404</p>
      <h1 className="mt-2 text-3xl font-bold tracking-tight">We couldn&apos;t find that page</h1>
      <p className="mt-3 text-muted">The link may be wrong, or the report may be gone.</p>
      <Link
        href="/"
        className="mt-8 inline-block rounded-xl bg-accent px-6 py-3 font-semibold text-bg transition hover:brightness-110"
      >
        Audit a website
      </Link>
    </main>
  );
}
