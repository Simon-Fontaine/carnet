"use client";

import { Sun } from "@carnet/core/glyphs";
import { Icon } from "@carnet/core/icon";
import { Moon } from "@carnet/core/papicons";
import { useEffect } from "react";
import { THEME_STORAGE_KEY as STORAGE_KEY } from "@/lib/theme";
import styles from "./theme-toggle.module.css";
import { buttonClass } from "./ui";

function readStored() {
  try {
    return localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

function setDark(dark: boolean) {
  document.documentElement.classList.toggle("dark", dark);
}

export function ThemeToggle({ label }: { label: string }) {
  // Follow the operating system until the visitor makes an explicit choice.
  useEffect(() => {
    const media = matchMedia("(prefers-color-scheme: dark)");
    const sync = () => {
      if (!readStored()) setDark(media.matches);
    };
    media.addEventListener("change", sync);
    return () => media.removeEventListener("change", sync);
  }, []);

  return (
    <button
      type="button"
      className={buttonClass("ghost", { icon: true })}
      aria-label={label}
      onClick={() => {
        const dark = !document.documentElement.classList.contains("dark");
        const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
        // Cross-fade between themes where the browser supports it.
        if (document.startViewTransition && !reduced)
          document.startViewTransition(() => setDark(dark));
        else setDark(dark);
        try {
          localStorage.setItem(STORAGE_KEY, dark ? "dark" : "light");
        } catch {
          // Storage can be blocked: the choice then lasts for this page only.
        }
      }}
    >
      {/* The icon shows the theme you would switch to. */}
      <Icon glyph={Moon} size="lg" className={styles.moon} />
      <Icon glyph={Sun} size="lg" className={styles.sun} />
    </button>
  );
}
