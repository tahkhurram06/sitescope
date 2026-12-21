"use client";

import { useState } from "react";

interface Props {
  /** What to copy. Defaults to this page's address. */
  text?: string;
  label?: string;
  copiedLabel?: string;
  className?: string;
}

/** Copies text to the clipboard and says so. */
export default function CopyLink({
  text,
  label = "Copy link to share",
  copiedLabel = "Link copied",
  className = "rounded-lg border border-line bg-surface px-4 py-2 text-sm font-medium transition hover:border-accent hover:text-accent",
}: Props) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");

  async function copy() {
    try {
      await navigator.clipboard.writeText(text ?? window.location.href);
      setState("copied");
    } catch {
      setState("failed");
    }
    setTimeout(() => setState("idle"), 2000);
  }

  return (
    <button type="button" onClick={copy} className={className}>
      <span aria-live="polite">
        {state === "copied" ? copiedLabel : state === "failed" ? "Copy it by hand instead" : label}
      </span>
    </button>
  );
}
