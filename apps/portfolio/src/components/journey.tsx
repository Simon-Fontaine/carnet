"use client";

import { cn } from "@carnet/core/cn";
import { Icon } from "@carnet/core/icon";
import { Cross, Menu, Paper } from "@carnet/core/papicons";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import type { Locale } from "@/i18n/config";
import { type StepId, sectionIcons } from "./icons";
import styles from "./journey.module.css";
import { LanguageSwitch } from "./language-switch";
import { ThemeToggle } from "./theme-toggle";
import { buttonClass, container } from "./ui";

export interface Step {
  id: StepId;
  label: string;
}

/**
 * Interpolates between section start positions at a reading line placed at
 * 30% of the viewport, so the progress track fills continuously while scrolling.
 */
export function getScrollProgress(
  starts: number[],
  scroll: number,
  viewport: number,
  page: number,
) {
  if (starts.length === 0 || scroll <= 1) return { active: 0, progress: 0 };
  if (scroll + viewport >= page - 2)
    return { active: starts.length - 1, progress: 1 };
  const marker = scroll + viewport * 0.3;
  let active = 0;
  for (let i = 0; i < starts.length; i++) if (marker >= starts[i]) active = i;
  const next = starts[active + 1];
  const fraction =
    next === undefined
      ? 0
      : Math.min(
          1,
          Math.max(0, (marker - starts[active]) / (next - starts[active])),
        );
  return {
    active,
    progress: starts.length < 2 ? 1 : (active + fraction) / (starts.length - 1),
  };
}

function useScrollProgress(idList: string, enabled: boolean) {
  const [state, setState] = useState({ active: 0, progress: 0 });
  useEffect(() => {
    if (!enabled) return setState({ active: 0, progress: 0 });
    const ids = idList.split(",");
    let frame = 0;
    let starts: number[] = [];
    const measure = () => {
      starts = ids.flatMap((id) => {
        const el = document.getElementById(id);
        return el ? [el.getBoundingClientRect().top + window.scrollY] : [];
      });
    };
    const update = () => {
      frame = 0;
      const next = getScrollProgress(
        starts,
        window.scrollY,
        window.innerHeight,
        document.documentElement.scrollHeight,
      );
      setState((prev) =>
        prev.active === next.active &&
        Math.abs(prev.progress - next.progress) < 0.002
          ? prev
          : next,
      );
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    const resize = () => {
      measure();
      schedule();
    };
    const observer = new ResizeObserver(resize);
    observer.observe(document.body);
    resize();
    window.addEventListener("scroll", schedule, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener("scroll", schedule);
    };
  }, [idList, enabled]);
  return state;
}

function Steps({
  steps,
  locale,
  home,
  active,
  progress,
  onNavigate,
}: {
  steps: Step[];
  locale: Locale;
  home: boolean;
  active: number;
  progress: number;
  onNavigate?: (id: string) => void;
}) {
  return (
    <div className={styles.stepsWrap}>
      {/* Reading progress: a track that fills as the page scrolls. */}
      <span className={styles.progressTrack} aria-hidden="true">
        <span
          className={styles.progressFill}
          style={{ transform: `scaleY(${home ? progress : 0})` }}
        />
      </span>
      <ol className={styles.stepsList}>
        {steps.map((step, index) => {
          const current = home && index === active;
          return (
            <li key={step.id}>
              <a
                href={`/${locale}#${step.id}`}
                aria-current={current ? "location" : undefined}
                onClick={() => onNavigate?.(step.id)}
                className={styles.stepLink}
              >
                <Icon
                  glyph={sectionIcons[step.id]}
                  size="lg"
                  className={current ? styles.stepIconActive : undefined}
                />
                {step.label}
              </a>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

export function Journey({
  locale,
  name,
  steps,
  cv,
  labels,
}: {
  locale: Locale;
  name: string;
  steps: Step[];
  cv: { href: string; label: string };
  labels: {
    nav: string;
    open: string;
    close: string;
    menu: string;
    theme: string;
    language: string;
  };
}) {
  const pathname = usePathname();
  const home = pathname === `/${locale}`;
  const { active, progress } = useScrollProgress(
    steps.map((step) => step.id).join(","),
    home,
  );
  const dialog = useRef<HTMLDialogElement>(null);
  const brand = (
    <a href={`/${locale}`} className={styles.brand}>
      {name}
    </a>
  );
  const onCv = pathname === cv.href;
  const cvLink = (
    <Link
      href={cv.href}
      aria-current={onCv ? "page" : undefined}
      onClick={() => dialog.current?.close()}
      className={buttonClass(onCv ? "primary" : "secondary")}
    >
      <Icon glyph={Paper} size="lg" />
      {cv.label}
    </Link>
  );

  const closeAndFocus = (id: string) => {
    dialog.current?.close();
    // Move focus to the section so keyboard users continue from there.
    setTimeout(
      () => document.getElementById(id)?.focus({ preventScroll: true }),
      0,
    );
  };

  return (
    <>
      {/* Large screens: fixed rail */}
      <aside className={styles.rail}>
        {brand}
        <nav aria-label={labels.nav}>
          <Steps
            steps={steps}
            locale={locale}
            home={home}
            active={active}
            progress={progress}
          />
        </nav>
        <div className={styles.railFooter}>
          {cvLink}
          <div className={styles.railControls}>
            <LanguageSwitch locale={locale} label={labels.language} />
            <ThemeToggle label={labels.theme} />
          </div>
        </div>
      </aside>

      {/* Smaller screens: sticky top bar with a progress line */}
      <header className={styles.topbar}>
        <div className={cn(container, styles.topbarInner)}>
          <span className={styles.brandOffset}>{brand}</span>
          <div className={styles.topbarActions}>
            <LanguageSwitch locale={locale} label={labels.language} compact />
            <ThemeToggle label={labels.theme} />
            <button
              type="button"
              className={buttonClass("ghost", { icon: true })}
              aria-label={labels.open}
              aria-haspopup="dialog"
              onClick={() => dialog.current?.showModal()}
            >
              <Icon glyph={Menu} size="lg" />
            </button>
          </div>
        </div>
        <span className={styles.topbarProgress} aria-hidden="true">
          <span
            className={styles.topbarProgressFill}
            style={{ transform: `scaleX(${home ? progress : 0})` }}
          />
        </span>
      </header>

      {/* biome-ignore lint/a11y/useKeyWithClickEvents: backdrop click is a mouse shortcut; keyboard users have Escape (native) and the close button. */}
      <dialog
        ref={dialog}
        className={styles.menuDialog}
        aria-label={labels.menu}
        onClick={(event) => {
          // A click on the backdrop (outside the panel) closes the menu.
          if (event.target === event.currentTarget) event.currentTarget.close();
        }}
      >
        <div className={styles.menuInner}>
          <div className={styles.menuHeader}>
            <span className={styles.brandOffset}>{brand}</span>
            <button
              type="button"
              className={buttonClass("ghost", {
                icon: true,
                className: styles.menuClose,
              })}
              aria-label={labels.close}
              onClick={() => dialog.current?.close()}
            >
              <Icon glyph={Cross} size="lg" />
            </button>
          </div>
          <nav aria-label={labels.nav}>
            <Steps
              steps={steps}
              locale={locale}
              home={home}
              active={active}
              progress={progress}
              onNavigate={closeAndFocus}
            />
          </nav>
          <div className={styles.menuFooter}>{cvLink}</div>
        </div>
      </dialog>
    </>
  );
}
