/**
 * The visitor's choice about anonymous analytics, the same in both apps: kept
 * in this browser (localStorage, no cookie); until they choose, nothing is
 * measured, and a browser that sends Global Privacy Control counts as a
 * refusal. Each app keeps its own storage key and draws its own card.
 */
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";

export type Choice = "granted" | "denied";

const OPEN = "consent:open";

/** Shows the card again, from a link anywhere on the page. */
export function openConsent() {
  window.dispatchEvent(new Event(OPEN));
}

function sendsGpc() {
  return (
    (navigator as Navigator & { globalPrivacyControl?: boolean })
      .globalPrivacyControl === true
  );
}

export type ConsentStore = ReturnType<typeof consentStore>;

/** One app's choice, kept under `key`. */
export function consentStore(key: string) {
  // Used only when storage is blocked: the choice then lasts for this page.
  let unsaved: Choice | null = null;
  const listeners = new Set<() => void>();

  /** The visitor's own choice, read fresh so a change in another tab counts too. */
  function read(): Choice | null {
    try {
      const value = localStorage.getItem(key);
      return value === "granted" || value === "denied" ? value : null;
    } catch {
      return unsaved;
    }
  }

  /** What applies now: the visitor's choice, else a refusal under GPC, else nothing yet. */
  function current(): Choice | null {
    return read() ?? (sendsGpc() ? "denied" : null);
  }

  return {
    read,
    current,
    save(choice: Choice) {
      unsaved = choice;
      try {
        localStorage.setItem(key, choice);
      } catch {
        // Storage blocked (private mode, settings): for this page only.
      }
      for (const listener of listeners) listener();
    },
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    /**
     * The analytics' `beforeSend`: nothing leaves once the visitor has
     * changed their mind, and an address leaves without its query and
     * fragment. `path` may hide more of it.
     */
    beforeSend(path = (pathname: string) => pathname) {
      return <T extends { url: string }>(event: T): T | null => {
        if (current() !== "granted") return null;
        const url = new URL(event.url, location.href);
        return { ...event, url: url.origin + path(url.pathname) };
      };
    },
  };
}

/** What applies now, kept up to date; nothing yet while on the server. */
export function useChoice(store: ConsentStore) {
  return useSyncExternalStore(store.subscribe, store.current, () => null);
}

/**
 * The card that asks. It opens by itself while there is no choice and no
 * GPC signal, and again on `openConsent()`: then it takes the focus, Escape
 * closes it, and closing gives the focus back. `status` is what it says when
 * opened again.
 */
export function useConsentCard(store: ConsentStore) {
  const [open, setOpen] = useState<"ask" | "review" | null>(null);
  const card = useRef<HTMLElement>(null);
  const opener = useRef<Element | null>(null);

  useEffect(() => {
    if (!store.read() && !sendsGpc()) setOpen("ask");
    const review = () => {
      opener.current = document.activeElement;
      setOpen("review");
    };
    window.addEventListener(OPEN, review);
    return () => window.removeEventListener(OPEN, review);
  }, [store]);

  const close = useCallback(() => {
    setOpen(null);
    if (opener.current instanceof HTMLElement) opener.current.focus();
    opener.current = null;
  }, []);

  useEffect(() => {
    if (open !== "review") return;
    card.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, close]);

  const decide = (choice: Choice) => {
    store.save(choice);
    close();
  };

  const status: Choice | "gpc" | null =
    open === "review" ? (store.read() ?? (sendsGpc() ? "gpc" : null)) : null;

  return { open, card, close, decide, status };
}
