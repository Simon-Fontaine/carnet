"use client";

import { cn } from "@carnet/core/cn";
import { useEffect, useState } from "react";
import styles from "./copy-button.module.css";
import { buttonClass } from "./ui";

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
      className={buttonClass("secondary", { className: styles.button })}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value);
          setCopied(true);
        } catch {
          // Clipboard unavailable: the address stays visible and selectable.
        }
      }}
    >
      <span className={cn(styles.label, copied && styles.leaveUp)}>{idle}</span>
      <span
        className={cn(styles.label, !copied && styles.enterBelow)}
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
