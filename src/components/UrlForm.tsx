"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

/** The box on the home page: type an address, start an audit, go to its page. */
export default function UrlForm() {
  const router = useRouter();
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const response = await fetch("/api/audits", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ url }),
      });
      const data = (await response.json()) as { id?: string; error?: { message: string } };
      if (!response.ok || !data.id) {
        setError(data.error?.message ?? "Something went wrong. Please try again.");
        setBusy(false);
        return;
      }
      router.push(`/audit/${data.id}`);
    } catch {
      setError("We couldn't reach SiteScope. Check your connection and try again.");
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate className="w-full">
      <div className="flex flex-col gap-3 sm:flex-row">
        <label htmlFor="site-url" className="sr-only">
          Website address
        </label>
        <input
          id="site-url"
          name="url"
          type="text"
          inputMode="url"
          autoComplete="url"
          autoCapitalize="none"
          spellCheck={false}
          placeholder="yourwebsite.com"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? "site-url-error" : undefined}
          className="min-w-0 flex-1 rounded-xl border border-line bg-surface px-4 py-3.5 text-base text-fg placeholder:text-muted/70 focus:border-accent focus:outline-none"
        />
        <button
          type="submit"
          disabled={busy}
          className="rounded-xl bg-accent px-6 py-3.5 text-base font-semibold text-bg transition hover:brightness-110 disabled:cursor-wait disabled:opacity-70"
        >
          {busy ? "Starting…" : "Audit my site"}
        </button>
      </div>
      <p id="site-url-error" role="alert" className="mt-3 min-h-6 text-sm text-poor">
        {error}
      </p>
    </form>
  );
}
