import type { Metadata } from "next";
import UrlForm from "@/components/UrlForm";

// Tells search engines this is the main address of the page.
export const metadata: Metadata = { alternates: { canonical: "/" } };

const WHAT = [
  { title: "Security", text: "HTTPS, security headers and leaked software versions." },
  { title: "SEO", text: "Titles, descriptions, sitemap and what Google can see." },
  { title: "Accessibility", text: "Whether everyone, on any device, can use the page." },
  { title: "Speed", text: "Real Lighthouse numbers from Google, in plain English." },
];

const STEPS = [
  "Paste your website address.",
  "We check it in about 30 seconds.",
  "Get a score and a short list of fixes, worst first.",
];

export default function Home() {
  return (
    <main className="mx-auto w-full max-w-5xl px-5">
      <section className="mx-auto max-w-2xl pb-14 pt-10 text-center sm:pt-16">
        <p className="mb-4 inline-block rounded-full border border-line bg-surface px-3 py-1 text-xs font-medium uppercase tracking-widest text-accent">
          Free. No sign-up.
        </p>
        <h1 className="text-4xl font-bold leading-[1.1] tracking-tight sm:text-6xl">
          Is your website <span className="text-accent">holding you back?</span>
        </h1>
        <p className="mx-auto mt-5 max-w-xl text-lg text-muted">
          Get a plain-English report on your site&apos;s security, SEO, accessibility and speed, with
          exactly what to fix first.
        </p>
        <div className="mx-auto mt-8 max-w-xl">
          <UrlForm />
        </div>
      </section>

      <section aria-labelledby="what" className="pb-14">
        <h2 id="what" className="sr-only">
          What we check
        </h2>
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {WHAT.map((item) => (
            <li key={item.title} className="rounded-2xl border border-line bg-surface p-5">
              <h3 className="font-semibold">{item.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-muted">{item.text}</p>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="how" className="pb-20">
        <h2 id="how" className="mb-5 text-center text-sm font-medium uppercase tracking-widest text-muted">
          How it works
        </h2>
        <ol className="grid gap-4 sm:grid-cols-3">
          {STEPS.map((step, i) => (
            <li key={step} className="flex items-start gap-4 rounded-2xl border border-line bg-surface-2/50 p-5">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-accent/15 font-mono text-sm text-accent">
                {i + 1}
              </span>
              <span className="pt-0.5">{step}</span>
            </li>
          ))}
        </ol>
      </section>
    </main>
  );
}
