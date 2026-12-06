"use client";

import { cn } from "@carnet/core/cn";
import { useEffect, useState } from "react";
import { buttonClass } from "./ui";

// Both labels share one grid cell, so the button keeps its width and the text
// swaps in place: the old one leaves upwards, the new one comes from below.
const label =
  "col-start-1 row-start-1 [transition:opacity_120ms_ease,translate_240ms_var(--ease-out)]";

/**
 * Copies a value to the clipboard. The label changes in place ("Copy address"
 * → "Copied") without resizing the button, and is announced to screen readers.
 */
export function CopyButton({
  value,
  label: idle,
  copiedLabel,
}: {
  value: string;
  label: string;
  copiedLabel: string;
}) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(timer);
  }, [copied]);

  return (
    <button
      type="button"
      className={buttonClass("secondary", { className: "inline-grid" })}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value);
          setCopied(true);
        } catch {
          // Clipboard unavailable: the address stays visible and selectable.
        }
      }}
    >
      <span className={cn(label, copied && "-translate-y-2 opacity-0")}>
        {idle}
      </span>
      <span
        className={cn(label, !copied && "translate-y-2 opacity-0")}
        aria-hidden="true"
      >
        {copiedLabel}
      </span>
      <span className="sr-only" aria-live="polite">
        {copied ? copiedLabel : ""}
      </span>
    </button>
  );
}
