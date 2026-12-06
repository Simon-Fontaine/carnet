/**
 * A small router over the History API: Carnet has a dozen pages, which
 * doesn't need a library.
 */
import {
  type AnchorHTMLAttributes,
  type MouseEvent,
  useMemo,
  useSyncExternalStore,
} from "react";

const listeners = new Set<() => void>();
const emit = () => {
  for (const listener of listeners) listener();
};
window.addEventListener("popstate", emit);
window.addEventListener("hashchange", emit);

export function navigate(
  to: string,
  options: { replace?: boolean; scroll?: boolean } = {},
) {
  const current = location.pathname + location.search + location.hash;
  const hashIndex = to.indexOf("#");
  const hashId = hashIndex >= 0 ? to.slice(hashIndex + 1) : "";
  if (to === current) {
    if (hashId) scrollToId(hashId, "smooth");
    return;
  }
  const samePath =
    (hashIndex >= 0 ? to.slice(0, hashIndex) : to) ===
    location.pathname + location.search;
  if (options.replace) history.replaceState(null, "", to);
  else history.pushState(null, "", to);
  emit();
  if (hashId) {
    if (!samePath) window.scrollTo(0, 0);
    scrollToId(hashId, samePath ? "smooth" : "instant");
  } else if (options.scroll !== false) {
    window.scrollTo(0, 0);
  }
}

/** Pages load on demand: the target may appear a few frames later. */
function scrollToId(id: string, behavior: ScrollBehavior) {
  const until = performance.now() + 3000;
  const look = () => {
    const target = document.getElementById(id);
    if (target) target.scrollIntoView({ block: "start", behavior });
    else if (performance.now() < until) requestAnimationFrame(look);
  };
  requestAnimationFrame(look);
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function usePathname(): string {
  return useSyncExternalStore(subscribe, () => location.pathname);
}

export function useSearchParams(): URLSearchParams {
  const search = useSyncExternalStore(subscribe, () => location.search);
  return useMemo(() => new URLSearchParams(search), [search]);
}

export function useHash(): string {
  return useSyncExternalStore(subscribe, () => location.hash.slice(1));
}

/** "/applications/:id" against "/applications/x7k2p9" → { id: "x7k2p9" }. */
export function match(
  pattern: string,
  path: string,
): Record<string, string> | null {
  const a = pattern.split("/").filter(Boolean);
  const b = path.split("/").filter(Boolean);
  if (a.length !== b.length) return null;
  const params: Record<string, string> = {};
  for (let i = 0; i < a.length; i++) {
    if (a[i].startsWith(":")) params[a[i].slice(1)] = decodeURIComponent(b[i]);
    else if (a[i] !== b[i]) return null;
  }
  return params;
}

export function Link({
  href,
  onClick,
  replace,
  ...props
}: AnchorHTMLAttributes<HTMLAnchorElement> & {
  href: string;
  replace?: boolean;
}) {
  const go = (event: MouseEvent<HTMLAnchorElement>) => {
    onClick?.(event);
    if (
      event.defaultPrevented ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey ||
      props.target === "_blank" ||
      !href.startsWith("/")
    )
      return;
    event.preventDefault();
    navigate(href, { replace });
  };
  return <a href={href} onClick={go} {...props} />;
}
