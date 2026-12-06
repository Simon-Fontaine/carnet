/**
 * The first visit's guided tour: six stops in the navigation, one card at a
 * time, with Back, Next, Skip and where it is ("2 / 6"). It points and never
 * moves the visitor. Finished or skipped, it stays so (a preference);
 * Réglages plays it again.
 *
 * Not a popover: a click elsewhere must not end it, and only one card shows
 * at a time anyway.
 */
import { useChoice } from "@carnet/core/consent";
import {
  autoUpdate,
  computePosition,
  flip,
  offset,
  shift,
} from "@floating-ui/dom";
import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { t } from "~/i18n";
import { consent } from "~/lib/consent";
import { readPref, writePref } from "~/lib/prefs";
import { useStore } from "~/lib/store";
import { usePathname } from "~/router";
import { Button } from "./ui";

const PREF = "carnet-tour";

interface Stop {
  /** The `data-tour` of what it points at: the first one on screen. */
  targets: string[];
  title: () => string;
  text: () => string;
}

const stops: Stop[] = [
  {
    // On a phone, the profile is under "Plus".
    targets: ["/profile", "more"],
    title: () => t("Votre profil", "Your profile"),
    text: () =>
      t(
        "Tout ce qui est vrai sur vous, écrit une fois. Vos CV et vos lettres y puisent.",
        "Everything true about you, written once. Your CVs and letters draw from it.",
      ),
  },
  {
    targets: ["/applications"],
    title: () => t("Vos candidatures", "Your applications"),
    text: () =>
      t(
        "Chaque candidature, son statut et ce qui s'est passé. Le bouton Nouvelle candidature en ajoute une.",
        "Each application, its status and what happened. The New application button adds one.",
      ),
  },
  {
    targets: ["/documents"],
    title: () => t("CV et lettres", "CVs and letters"),
    text: () =>
      t(
        "Un CV ou une lettre par candidature, adapté depuis votre profil et prêt à imprimer en PDF.",
        "A CV or a letter for each application, adapted from your profile and ready to print as a PDF.",
      ),
  },
  {
    targets: ["/"],
    title: () => t("Aujourd'hui", "Today"),
    text: () =>
      t(
        "Ce qui approche, ce qu'il reste à faire et les relances à envoyer.",
        "What's coming, what's left to do and the follow-ups to send.",
      ),
  },
  {
    targets: ["assistant"],
    title: () => t("L'assistant", "The assistant"),
    text: () =>
      t(
        "Demandez-lui quoi faire ensuite, le point sur votre semaine ou une relance à envoyer. Il lit vos candidatures, sans rien modifier.",
        "Ask it what to do next, how your week went or for a follow-up to send. It reads your applications and changes nothing.",
      ),
  },
  {
    targets: ["/settings", "more"],
    title: () => t("Votre sauvegarde", "Your backup"),
    text: () =>
      t(
        "Tout reste dans ce navigateur. Dans Réglages, gardez-en une copie, ici ou ailleurs.",
        "Everything stays in this browser. In Settings, keep a copy of it, here or elsewhere.",
      ),
  },
];

/** The stop shown, or null. */
let current: number | null = null;
/** Started by itself once per visit, even where preferences can't be kept. */
let started = false;
const listeners = new Set<() => void>();

function go(stop: number | null) {
  current = stop;
  for (const listener of listeners) listener();
}

function end() {
  writePref(PREF, "done");
  go(null);
}

/** Plays the tour again (Réglages). */
export function startTour() {
  go(0);
}

if (typeof window !== "undefined") {
  window.addEventListener("carnet:reset-tour", () => {
    started = false;
    go(null);
  });
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export function Tour() {
  const store = useStore();
  const pathname = usePathname();
  // After the analytics question: never two cards at once. Wait for Today
  // ("/") so finishing /welcome → /profile isn't interrupted mid-typing.
  const decided = useChoice(consent) !== null;
  const stop = useSyncExternalStore(subscribe, () => current);
  useEffect(() => {
    if (
      started ||
      pathname !== "/" ||
      !store.startedAt ||
      !decided ||
      readPref(PREF) === "done"
    )
      return;
    started = true;
    go(0);
  }, [pathname, store.startedAt, decided]);
  return stop === null ? null : <Card key={stop} index={stop} />;
}

function shown(name: string) {
  return [
    ...document.querySelectorAll<HTMLElement>(`[data-tour="${name}"]`),
  ].find((el) => el.getClientRects().length > 0);
}

function Card({ index }: { index: number }) {
  const stop = stops[index];
  const card = useRef<HTMLDivElement>(null);
  const ring = useRef<HTMLDivElement>(null);
  const focused = useRef(false);
  const id = useId();
  const [target, setTarget] = useState<HTMLElement | null>(null);

  // The sidebar, or the tabs on a phone: found again when the layout changes.
  useLayoutEffect(() => {
    const find = () => setTarget(stop.targets.map(shown).find(Boolean) ?? null);
    find();
    window.addEventListener("resize", find);
    return () => window.removeEventListener("resize", find);
  }, [stop]);

  useLayoutEffect(() => {
    const el = card.current;
    const around = ring.current;
    if (!el || !around || !target) return;
    const place = () => {
      // 4 px around the target, within the screen (a tab sits at its edge).
      const box = target.getBoundingClientRect();
      const left = Math.max(2, box.left - 4);
      const top = Math.max(2, box.top - 4);
      const right = Math.min(innerWidth - 2, box.right + 4);
      const bottom = Math.min(innerHeight - 2, box.bottom + 4);
      Object.assign(around.style, {
        left: `${left}px`,
        top: `${top}px`,
        width: `${right - left}px`,
        height: `${bottom - top}px`,
        visibility: "visible",
      });
      void computePosition(target, el, {
        strategy: "fixed",
        placement: "right-start",
        middleware: [
          offset(12),
          flip({ fallbackPlacements: ["top", "bottom"], padding: 12 }),
          shift({ padding: 12 }),
        ],
      }).then(({ x, y }) => {
        Object.assign(el.style, {
          left: `${x}px`,
          top: `${y}px`,
          visibility: "visible",
        });
        // The keyboard follows the tour, once the card shows: hidden until
        // placed, it couldn't take the focus.
        if (focused.current) return;
        focused.current = true;
        el.querySelector<HTMLElement>("[data-next]")?.focus({
          preventScroll: true,
        });
      });
    };
    return autoUpdate(target, el, place);
  }, [target]);

  const last = index === stops.length - 1;
  return (
    <>
      <div
        ref={ring}
        aria-hidden
        className="pointer-events-none invisible fixed z-40 rounded-lg ring-2 ring-accent print:hidden"
      />
      <div
        ref={card}
        role="dialog"
        aria-labelledby={`${id}-title`}
        aria-describedby={`${id}-text`}
        onKeyDown={(e) => {
          if (e.key === "Escape") end();
        }}
        className="invisible fixed top-0 left-0 z-40 w-80 animate-pop rounded-lg border border-line bg-surface p-4 text-sm shadow-lg print:hidden"
      >
        <p id={`${id}-title`} className="font-semibold text-ink">
          {stop.title()}
        </p>
        <p id={`${id}-text`} className="mt-1 text-ink-2">
          {stop.text()}
        </p>
        <div className="mt-3 flex items-center gap-2">
          <span className="mr-auto text-xs text-ink-3 tabular-nums">
            {index + 1} / {stops.length}
          </span>
          <Button size="sm" variant="ghost" onClick={end}>
            {t("Passer", "Skip")}
          </Button>
          {index > 0 && (
            <Button size="sm" variant="ghost" onClick={() => go(index - 1)}>
              {t("Retour", "Back")}
            </Button>
          )}
          <Button
            size="sm"
            variant="primary"
            data-next
            onClick={() => (last ? end() : go(index + 1))}
          >
            {last ? t("Terminer", "Done") : t("Suivant", "Next")}
          </Button>
        </div>
      </div>
    </>
  );
}
