/**
 * Cmd/Ctrl+K quick-jump palette: jump straight to any application, CV, letter,
 * activity, profile section, page, or frequent action from anywhere in Carnet.
 */
import { cn } from "@carnet/core/cn";
import { profileLanguages } from "@carnet/core/profile";
import { tr } from "@carnet/core/text";
import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { t, uiLang } from "~/i18n";
import { createCv } from "~/lib/actions";
import { openAssistant } from "~/lib/assistant";
import { compact } from "~/lib/dates";
import { getStoreIndexes } from "~/lib/indexes";
import { shownStatus } from "~/lib/insights";
import { useStore } from "~/lib/store";
import { setTheme } from "~/lib/theme";
import { activityInfo, statusInfo } from "~/lib/vocab";
import { navigate } from "~/router";
import { Icon, type IconName } from "./icons";
import { openNewApplication } from "./new-application";
import { attempt } from "./overlays";
import styles from "./quick-jump.module.css";
import { dotTones, type Tone } from "./ui";

let opened = false;
const listeners = new Set<() => void>();
const emit = () => {
  for (const listener of listeners) listener();
};

export function openQuickJump() {
  opened = true;
  emit();
}

function setQuickJump(next: boolean) {
  if (opened === next) return;
  opened = next;
  emit();
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

const fold = (value: string) =>
  value
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();

interface JumpItem {
  id: string;
  group: string;
  label: string;
  meta?: string;
  icon: IconName;
  tone?: Tone;
  keywords: string;
  run: () => void;
}

export function QuickJump() {
  const open = useSyncExternalStore(
    subscribe,
    () => opened,
    () => false,
  );

  // Global Cmd/Ctrl+K shortcut anywhere in the app (zero store subscription while closed).
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey) || event.altKey || event.shiftKey)
        return;
      if (event.key.toLowerCase() !== "k") return;
      // Don't stack over another open modal dialog.
      if (!opened && document.querySelector("dialog[open]")) return;
      event.preventDefault();
      setQuickJump(!opened);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return open ? <QuickJumpDialog /> : null;
}

function QuickJumpDialog() {
  const store = useStore();
  const lang = uiLang();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const listId = useId();

  // Open the native top-layer <dialog> on mount and focus the search field.
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (!dialog.open) dialog.showModal();
    requestAnimationFrame(() => inputRef.current?.focus());
    return () => {
      if (dialog.open) dialog.close();
    };
  }, []);

  const items = useMemo((): JumpItem[] => {
    const q = fold(query.trim());
    const matches = (haystack: string) =>
      !q || q.split(/\s+/).every((token) => haystack.includes(token));

    const actionsGroup = t("quickJump.actions");
    const pagesGroup = t("quickJump.pages");
    const appsGroup = t("nav.applications");
    const docsGroup = t("nav.documents");
    const actsGroup = t("nav.activities");
    const profileGroup = t("nav.profile");

    const list: JumpItem[] = [];

    const actions: JumpItem[] = [
      {
        id: "act:new-app",
        group: actionsGroup,
        label: t("common.newApplication"),
        icon: "plus",
        keywords: fold(
          `${t("common.newApplication")} ${t("nav.applications")} create add`,
        ),
        run: () => openNewApplication(),
      },
      {
        id: "act:new-cv",
        group: actionsGroup,
        label: t("common.newCv"),
        icon: "documents",
        keywords: fold(`${t("common.newCv")} cv create`),
        run: () =>
          attempt(() =>
            navigate(`/editor/${createCv({ lang, title: t("common.newCv") })}`),
          ),
      },
      {
        id: "act:assistant",
        group: actionsGroup,
        label: t("nav.assistant"),
        icon: "sparkles",
        keywords: fold(`${t("nav.assistant")} ai ia chat`),
        run: () => openAssistant(),
      },
      {
        id: "act:theme",
        group: actionsGroup,
        label: t("quickJump.switchTheme"),
        icon: "moon",
        keywords: fold(
          `${t("quickJump.switchTheme")} ${t("shell.light")} ${t("shell.dark")} theme`,
        ),
        run: () =>
          setTheme(
            document.documentElement.classList.contains("dark")
              ? "light"
              : "dark",
          ),
      },
    ];
    for (const item of actions) if (matches(item.keywords)) list.push(item);

    const pages: JumpItem[] = [
      {
        id: "page:today",
        group: pagesGroup,
        label: t("common.today"),
        icon: "today",
        keywords: fold(`${t("common.today")} home dashboard`),
        run: () => navigate("/"),
      },
      {
        id: "page:applications",
        group: pagesGroup,
        label: t("nav.applications"),
        icon: "applications",
        keywords: fold(`${t("nav.applications")} jobs`),
        run: () => navigate("/applications"),
      },
      {
        id: "page:activities",
        group: pagesGroup,
        label: t("nav.activities"),
        icon: "activities",
        keywords: fold(`${t("nav.activities")} events`),
        run: () => navigate("/activities"),
      },
      {
        id: "page:documents",
        group: pagesGroup,
        label: t("nav.documents"),
        icon: "documents",
        keywords: fold(`${t("nav.documents")} cv letter templates`),
        run: () => navigate("/documents"),
      },
      {
        id: "page:profile",
        group: pagesGroup,
        label: t("nav.profile"),
        icon: "profile",
        keywords: fold(`${t("nav.profile")} bio experience`),
        run: () => navigate("/profile"),
      },
      {
        id: "page:report",
        group: pagesGroup,
        label: t("nav.record"),
        icon: "report",
        keywords: fold(`${t("nav.record")} ${t("report.doc.title")} excel pdf`),
        run: () => navigate("/report"),
      },
      {
        id: "page:settings",
        group: pagesGroup,
        label: t("nav.settings"),
        icon: "settings",
        keywords: fold(`${t("nav.settings")} backup sync theme`),
        run: () => navigate("/settings"),
      },
    ];
    for (const item of pages) if (matches(item.keywords)) list.push(item);

    const cap = q ? 6 : 4;

    const apps = [...store.applications]
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .map((a): JumpItem => {
        const st = statusInfo[shownStatus(a, store.settings)];
        return {
          id: `app:${a.id}`,
          group: appsGroup,
          label: a.company,
          meta: [a.position, st.label].filter(Boolean).join(" · "),
          icon: "applications",
          tone: st.tone,
          keywords: fold(
            `${a.company} ${a.position} ${a.location} ${st.label} ${a.reference}`,
          ),
          run: () => navigate(`/applications/${a.id}`),
        };
      })
      .filter((item) => matches(item.keywords))
      .slice(0, cap);
    list.push(...apps);

    const appById = getStoreIndexes(store).applicationsById;
    const docs = [...store.documents]
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .map((d): JumpItem => {
        const kind = d.kind === "cv" ? "CV" : t("documents.letter");
        const company = d.applicationId
          ? appById.get(d.applicationId)?.company
          : "";
        return {
          id: `doc:${d.id}`,
          group: docsGroup,
          label: d.title,
          meta: [kind, d.lang.toUpperCase(), company]
            .filter(Boolean)
            .join(" · "),
          icon: d.sentAt ? "lock" : "documents",
          keywords: fold(`${d.title} ${kind} ${d.lang} ${company}`),
          run: () => navigate(`/editor/${d.id}`),
        };
      })
      .filter((item) => matches(item.keywords))
      .slice(0, cap);
    list.push(...docs);

    if (q) {
      const acts = [...store.activities]
        .sort((a, b) => b.date.localeCompare(a.date))
        .map((a): JumpItem => {
          const info = activityInfo[a.kind];
          return {
            id: `activity:${a.id}`,
            group: actsGroup,
            label: a.title || t("common.untitled"),
            meta: [compact(a.date), info.label, a.organisation]
              .filter(Boolean)
              .join(" · "),
            icon: "activities",
            tone: info.tone,
            keywords: fold(
              `${a.title} ${a.organisation} ${a.place} ${info.label} ${a.detail}`,
            ),
            run: () => navigate(`/activities#${a.id}`),
          };
        })
        .filter((item) => matches(item.keywords))
        .slice(0, cap);
      list.push(...acts);

      const langs = profileLanguages(store.profile, lang);
      const sections = store.profile.sections
        .map((s): JumpItem => {
          const title = tr(s.title, lang, langs) || t("common.untitled");
          return {
            id: `sec:${s.id}`,
            group: profileGroup,
            label: title,
            meta: t("nav.profile"),
            icon: "profile",
            keywords: fold(`${title} ${t("nav.profile")}`),
            run: () => navigate(`/profile#s-${s.id}`),
          };
        })
        .filter((item) => matches(item.keywords))
        .slice(0, cap);
      list.push(...sections);
    }

    return list;
  }, [query, store, lang]);

  const clampedIndex = items.length
    ? Math.min(activeIndex, items.length - 1)
    : 0;
  const activeItem = items[clampedIndex];

  useEffect(() => {
    if (!activeItem) return;
    listRef.current
      ?.querySelector<HTMLElement>(
        `[data-jump-id="${CSS.escape(activeItem.id)}"]`,
      )
      ?.scrollIntoView({ block: "nearest" });
  }, [activeItem]);

  const execute = (item: JumpItem) => {
    setQuickJump(false);
    item.run();
  };

  // Group items preserving display order.
  const groups: {
    name: string;
    entries: { item: JumpItem; index: number }[];
  }[] = [];
  const byName = new Map<string, { item: JumpItem; index: number }[]>();
  items.forEach((item, index) => {
    let bucket = byName.get(item.group);
    if (!bucket) {
      bucket = [];
      byName.set(item.group, bucket);
      groups.push({ name: item.group, entries: bucket });
    }
    bucket.push({ item, index });
  });

  return (
    <dialog
      ref={dialogRef}
      aria-label={t("quickJump.title")}
      onClose={() => setQuickJump(false)}
      onCancel={(e) => {
        e.preventDefault();
        setQuickJump(false);
      }}
      onMouseDown={(e) => {
        if (e.target === dialogRef.current) setQuickJump(false);
      }}
      className={styles.dialog}
    >
      <div className={styles.shell}>
        <div className={styles.header}>
          <Icon name="search" size="sm" className={styles.searchIcon} />
          <input
            ref={inputRef}
            type="text"
            role="combobox"
            aria-expanded="true"
            aria-controls={listId}
            aria-activedescendant={
              activeItem ? `${listId}-${activeItem.id}` : undefined
            }
            aria-label={t("quickJump.placeholder")}
            placeholder={t("quickJump.placeholder")}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActiveIndex(0);
            }}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") {
                e.preventDefault();
                if (items.length) setActiveIndex((i) => (i + 1) % items.length);
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                if (items.length)
                  setActiveIndex((i) => (i - 1 + items.length) % items.length);
              } else if (e.key === "Home") {
                e.preventDefault();
                setActiveIndex(0);
              } else if (e.key === "End") {
                e.preventDefault();
                if (items.length) setActiveIndex(items.length - 1);
              } else if (e.key === "Enter" && activeItem) {
                e.preventDefault();
                execute(activeItem);
              }
            }}
            className={styles.input}
          />
          {query && (
            <button
              type="button"
              aria-label={t("common.clear")}
              onClick={() => {
                setQuery("");
                setActiveIndex(0);
                inputRef.current?.focus();
              }}
              className={styles.clearBtn}
            >
              <Icon name="x" size="xs" />
            </button>
          )}
          <kbd className={styles.kbd}>Esc</kbd>
        </div>

        <div ref={listRef} id={listId} role="listbox" className={styles.list}>
          {groups.length === 0 ? (
            <p className={styles.empty}>
              {t("quickJump.nothingMatches", { query: query.trim() })}
            </p>
          ) : (
            groups.map((group) => (
              <div key={group.name} className={styles.group}>
                <div className={styles.groupLabel}>{group.name}</div>
                {group.entries.map(({ item, index }) => {
                  const active = index === clampedIndex;
                  return (
                    <button
                      key={item.id}
                      id={`${listId}-${item.id}`}
                      type="button"
                      role="option"
                      aria-selected={active}
                      data-jump-id={item.id}
                      onMouseEnter={() => setActiveIndex(index)}
                      onClick={() => execute(item)}
                      className={cn(
                        styles.option,
                        active && styles.optionActive,
                      )}
                    >
                      {item.tone ? (
                        <span
                          aria-hidden="true"
                          className={cn(styles.dot, dotTones[item.tone])}
                        />
                      ) : (
                        <Icon
                          name={item.icon}
                          size="sm"
                          className={cn(
                            styles.itemIcon,
                            active && styles.itemIconActive,
                          )}
                        />
                      )}
                      <span className={styles.itemLabel}>{item.label}</span>
                      {item.meta && (
                        <span className={styles.itemMeta}>{item.meta}</span>
                      )}
                    </button>
                  );
                })}
              </div>
            ))
          )}
        </div>
      </div>
    </dialog>
  );
}
