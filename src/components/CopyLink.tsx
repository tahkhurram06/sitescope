"use client";

import { useState } from "react";

/** Copies this page's address, so a report can be sent to a client or a colleague. */
export default function CopyLink() {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");

  async function copy() {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setState("copied");
    } catch {
      setState("failed");
    }
    setTimeout(() => setState("idle"), 2000);
  }

  return (
    <button
      type="button"
      onClick={copy}
      className="rounded-lg border border-line bg-surface px-4 py-2 text-sm font-medium transition hover:border-accent hover:text-accent"
    >
      <span aria-live="polite">
        {state === "copied" ? "Link copied" : state === "failed" ? "Copy the address bar instead" : "Copy link to share"}
      </span>
    </button>
  );
}
