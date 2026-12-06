"use client";

import { cn } from "@carnet/core/cn";
import { openConsent, useChoice, useConsentCard } from "@carnet/core/consent";
import dynamic from "next/dynamic";
import { type RefObject, useEffect, useState } from "react";
import { consent } from "@/lib/consent";
import { buttonClass, link } from "./ui";

// Downloaded only once the visitor accepts: before that, not a byte of it.
const VercelAnalytics = dynamic(() => import("./analytics"), { ssr: false });

export interface ConsentLabels {
  title: string;
  text: string;
  more: string;
  accept: string;
  decline: string;
  accepted: string;
  declined: string;
  gpc: string;
}

// Distance the card keeps from the buttons it must not cover.
const CLEARANCE = 8;

/**
 * Whether the card would sit on (or right against) a button of a group marked
 * `data-keep-clear`: the CV and contact buttons. It starts as true so the card
 * never covers them, not even for one frame, and is checked again on scroll.
 */
function useCovers(card: RefObject<HTMLElement | null>, active: boolean) {
  const [covers, setCovers] = useState(true);
  useEffect(() => {
    const element = card.current;
    if (!active || !element) return;
    const targets = [
      ...document.querySelectorAll("[data-keep-clear] :is(a, button)"),
    ];
    let frame = 0;
    const check = () => {
      frame = 0;
      const c = element.getBoundingClientRect();
      setCovers(
        targets.some((target) => {
          const t = target.getBoundingClientRect();
          return (
            t.bottom + CLEARANCE > c.top &&
            t.top - CLEARANCE < c.bottom &&
            t.right + CLEARANCE > c.left &&
            t.left - CLEARANCE < c.right
          );
        }),
      );
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(check);
    };
    check();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
    };
  }, [card, active]);
  return covers;
}

/** Room at the end of the page, so the card never hides its last lines for good. */
function useReservedSpace(
  card: RefObject<HTMLElement | null>,
  active: boolean,
) {
  useEffect(() => {
    const element = card.current;
    if (!active || !element) return;
    const root = document.documentElement;
    const measure = () =>
      root.style.setProperty(
        "--consent-space",
        `${Math.ceil(window.innerHeight - element.getBoundingClientRect().top)}px`,
      );
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    window.addEventListener("resize", measure);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", measure);
      root.style.removeProperty("--consent-space");
    };
  }, [card, active]);
}

/**
 * Asks once whether the visitor accepts anonymous analytics, and loads them
 * only if so. A browser that sends Global Privacy Control is not asked: it
 * counts as a refusal. The footer link (ConsentLink) shows the choice again.
 */
export function Consent({
  privacyHref,
  labels,
}: {
  privacyHref: string;
  labels: ConsentLabels;
}) {
  const choice = useChoice(consent);
  // "ask": no choice yet. "review": opened again from the footer link.
  const { open, card, decide, status } = useConsentCard(consent);
  const covers = useCovers(card, open === "ask");
  useReservedSpace(card, open !== null);
  const said = {
    granted: labels.accepted,
    denied: labels.declined,
    gpc: labels.gpc,
  };

  return (
    <>
      {choice === "granted" && <VercelAnalytics />}
      {open && (
        <section
          ref={card}
          tabIndex={-1}
          aria-label={labels.title}
          className={cn(
            "fixed inset-x-3 bottom-3 z-30 rounded-panel border-2 bg-background p-4 text-meta leading-snug transition-[opacity,visibility] duration-240 sm:inset-x-auto sm:right-4 sm:bottom-4 sm:w-100 sm:p-5",
            open === "ask" &&
              covers &&
              "pointer-events-none invisible opacity-0",
          )}
        >
          <p>
            {labels.text}{" "}
            <a href={privacyHref} className={link}>
              {labels.more}
            </a>
          </p>
          {status && (
            <p className="mt-2 text-muted-foreground">{said[status]}</p>
          )}
          <div className="mt-3 flex gap-2">
            <button
              type="button"
              className={buttonClass("secondary", { className: "flex-1" })}
              onClick={() => decide("granted")}
            >
              {labels.accept}
            </button>
            <button
              type="button"
              className={buttonClass("secondary", { className: "flex-1" })}
              onClick={() => decide("denied")}
            >
              {labels.decline}
            </button>
          </div>
        </section>
      )}
    </>
  );
}

/** The footer link that shows the choice again. */
export function ConsentLink({ label }: { label: string }) {
  return (
    <button type="button" className={link} onClick={openConsent}>
      {label}
    </button>
  );
}
