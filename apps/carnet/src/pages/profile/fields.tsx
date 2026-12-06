/**
 * The profile editor's fields. Texts follow the language(s) the profile is
 * written in: one language, or French and English side by side. Links,
 * dates and lists are checked when the field is left, so the profile stays
 * valid and saves as one types.
 */
import { cn } from "@carnet/core/cn";
import { move } from "@carnet/core/cv";
import {
  type Highlight,
  newId,
  type Period,
  type ProfileText,
} from "@carnet/core/profile";
import { langName, tr } from "@carnet/core/text";
import {
  type ChangeEvent,
  createContext,
  type ReactNode,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import { MonthPicker } from "~/components/date-field";
import { Icon } from "~/components/icons";
import { undoToast } from "~/components/overlays";
import { SortableList } from "~/components/sortable";
import { Button, Checkbox, IconButton, OptionalMark } from "~/components/ui";
import { type Lang, t, uiLang } from "~/i18n";

/** The language(s) actively maintained in the profile, and the 1–2 currently shown. */
export interface Writing {
  languages: Lang[];
  shown: [Lang] | [Lang, Lang];
}

export const WritingContext = createContext<Writing>({
  languages: ["fr"],
  shown: ["fr"],
});

const box =
  "w-full min-w-0 rounded-md border border-line bg-surface px-2.5 text-ink transition-colors hover:border-line-strong focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent-soft disabled:bg-sunken disabled:text-ink-3";
const lineBox = cn(box, "h-8");
const areaBox = cn(
  box,
  "min-h-16 resize-none py-1.5 leading-relaxed field-sizing-content",
);

const inLangLabel = (lang: Lang) => {
  const ui = uiLang();
  const name = langName(lang, ui);
  return t(`en ${name}`, `in ${name}`);
};

/**
 * Languages from `targets` that a localized text still lacks: empty when the
 * text is shared across all languages (plain string) or has no text at all.
 */
export function missingLangs(
  text: ProfileText | undefined,
  targets: readonly Lang[],
): Lang[] {
  if (!text || typeof text === "string") return [];
  const hasAny = Object.values(text).some((v) => Boolean(v?.trim()));
  if (!hasAny) return [];
  return targets.filter((l) => !text[l]?.trim());
}

/** Whether `lang` is missing a translation in a localized text. */
export function isMissingLang(
  text: ProfileText | undefined,
  lang: Lang,
  targets: readonly Lang[],
): boolean {
  return missingLangs(text, targets).includes(lang);
}

/** The text in one language only, without falling back to another. */
export function own(text: ProfileText | undefined, lang: Lang): string {
  if (text === undefined) return "";
  return typeof text === "string" ? text : (text[lang] ?? "");
}

/**
 * Write one language of a text without ever clobbering sibling languages.
 * Collapses back to a shared plain string only when every active language
 * (and every present key) carries the exact same non-empty value.
 */
export function writeText(
  old: ProfileText | undefined,
  lang: Lang,
  value: string,
  languages: readonly Lang[],
): ProfileText | undefined {
  if (typeof old === "string" && old !== "" && languages.length <= 1)
    return value || undefined;
  const next: Record<string, string> = {};
  if (typeof old === "string") {
    if (old) for (const l of languages) next[l] = old;
  } else if (old) {
    for (const [k, v] of Object.entries(old)) if (v) next[k] = v;
  }
  if (value) next[lang] = value;
  else delete next[lang];
  const keys = Object.keys(next);
  if (!keys.length) return undefined;
  if (
    languages.length > 1 &&
    languages.every((l) => next[l] !== undefined) &&
    keys.every((k) => next[k] === next[keys[0]])
  )
    return next[keys[0]];
  return next;
}

export function FieldLabel({
  htmlFor,
  hint,
  hidden,
  children,
}: {
  htmlFor?: string;
  hint?: ReactNode;
  /** For screen readers only. */
  hidden?: boolean;
  children: ReactNode;
}) {
  return (
    <div
      className={cn(
        "mb-1 flex flex-wrap items-baseline gap-x-2",
        hidden && "sr-only",
      )}
    >
      <label htmlFor={htmlFor} className="text-sm font-medium text-ink-2">
        {children}
      </label>
      {hint && <span className="text-sm text-ink-3">{hint}</span>}
    </div>
  );
}

function LangTag({ lang, missing }: { lang: Lang; missing: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "pointer-events-none absolute top-2 right-2 text-2xs font-semibold",
        missing ? "text-amber" : "text-ink-3",
      )}
    >
      {lang.toUpperCase()}
    </span>
  );
}

/** Side by side, the field still to translate is tinted, and says so. */
const missingBox = "border-amber/50 bg-amber-soft/60";
const sideLabel = (label: string, lang: Lang, missing: boolean) =>
  `${label} (${inLangLabel(lang)}${missing ? t(", à traduire", ", to translate") : ""})`;

/** Keep typing local and flush to the store shortly after (or on blur/unmount). */
function useDebounced<T>(value: T, onCommit: (next: T) => void, delay = 200) {
  const [draft, setDraft] = useState(value);
  const dirty = useRef(false);
  const latest = useRef(draft);
  const commitRef = useRef(onCommit);
  commitRef.current = onCommit;
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => {
    if (!dirty.current) {
      setDraft(value);
      latest.current = value;
    }
  }, [value]);

  const flush = () => {
    clearTimeout(timer.current);
    if (!dirty.current) return;
    dirty.current = false;
    commitRef.current(latest.current);
  };

  useEffect(() => () => flush(), []);

  const change = (next: T) => {
    dirty.current = true;
    latest.current = next;
    setDraft(next);
    clearTimeout(timer.current);
    timer.current = setTimeout(flush, delay);
  };

  return { draft, change, flush };
}

/** A text in the profile's language(s). */
export function TextField({
  label,
  hint,
  value,
  onChange,
  multiline,
  placeholder,
  maxLength = 4000,
  hideLabel,
  autoFocus,
}: {
  label: string;
  hint?: ReactNode;
  value: ProfileText | undefined;
  onChange: (value: ProfileText | undefined) => void;
  multiline?: boolean;
  placeholder?: string;
  maxLength?: number;
  hideLabel?: boolean;
  autoFocus?: boolean;
}) {
  const writing = useContext(WritingContext);
  const id = useId();
  const { draft, change, flush } = useDebounced(value, onChange);
  const langs = writing.shown;
  const multi = writing.languages.length > 1;
  const side = langs.length > 1;
  return (
    <div>
      <FieldLabel htmlFor={`${id}-${langs[0]}`} hint={hint} hidden={hideLabel}>
        {label}
      </FieldLabel>
      <div className={cn("grid gap-2", side && "sm:grid-cols-2")}>
        {langs.map((lang) => {
          const fallback =
            typeof draft === "object"
              ? tr(
                  draft,
                  writing.languages.find((l) => l !== lang) ?? lang,
                  writing.languages,
                )
              : undefined;
          const missing = multi && isMissingLang(draft, lang, writing.languages);
          const props = {
            id: `${id}-${lang}`,
            lang,
            spellCheck: true,
            maxLength,
            autoFocus: autoFocus && lang === langs[0],
            value: own(draft, lang),
            // Another language's wording shows what to translate.
            placeholder: fallback || placeholder,
            "aria-label": multi ? sideLabel(label, lang, missing) : undefined,
            "data-missing": missing || undefined,
            onChange: (
              e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>,
            ) =>
              change(
                writeText(draft, lang, e.target.value, writing.languages),
              ),
            onBlur: flush,
          };
          const className = cn(multi && "pr-8", missing && missingBox);
          return (
            <div key={lang} className="relative">
              {multiline ? (
                <textarea {...props} className={cn(areaBox, className)} />
              ) : (
                <input {...props} className={cn(lineBox, className)} />
              )}
              {multi && <LangTag lang={lang} missing={missing} />}
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** A plain value, the same in every language: a name, an e-mail, a city. */
export function PlainField({
  label,
  hint,
  value,
  onChange,
  placeholder,
  maxLength,
  type = "text",
  autoComplete,
}: {
  label: string;
  hint?: ReactNode;
  value: string | undefined;
  onChange: (value: string) => void;
  placeholder?: string;
  maxLength: number;
  type?: "text" | "email" | "tel";
  autoComplete?: string;
}) {
  const id = useId();
  const { draft, change, flush } = useDebounced(value ?? "", onChange);
  return (
    <div>
      <FieldLabel htmlFor={id} hint={hint}>
        {label}
      </FieldLabel>
      <input
        id={id}
        type={type}
        value={draft}
        placeholder={placeholder}
        maxLength={maxLength}
        autoComplete={autoComplete}
        onChange={(e) => change(e.target.value)}
        onBlur={flush}
        className={lineBox}
      />
    </div>
  );
}

/** "linkedin.com/in/x" → "https://linkedin.com/in/x"; null when it isn't a web address. */
export function normalizeUrl(input: string): string | null {
  const raw = input.trim();
  const url = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
  if (url.length > 500 || !/^https?:\/\/[^\s]+$/i.test(url)) return null;
  try {
    return new URL(url).hostname.includes(".") ? url : null;
  } catch {
    return null;
  }
}

/** A web address, checked (and completed with https://) when the field is left. */
export function UrlField({
  label,
  hint,
  value,
  onChange,
  placeholder = "https://…",
}: {
  label: string;
  hint?: ReactNode;
  value: string | undefined;
  onChange: (value: string | undefined) => void;
  placeholder?: string;
}) {
  const id = useId();
  const [text, setText] = useState(value ?? "");
  const [error, setError] = useState(false);
  useEffect(() => {
    setText(value ?? "");
    setError(false);
  }, [value]);
  const commit = () => {
    if (!text.trim()) {
      setError(false);
      if (value) onChange(undefined);
      return;
    }
    const url = normalizeUrl(text);
    if (!url) return setError(true);
    setError(false);
    setText(url);
    if (url !== value) onChange(url);
  };
  return (
    <div>
      <FieldLabel htmlFor={id} hint={hint}>
        {label}
      </FieldLabel>
      <input
        id={id}
        type="text"
        inputMode="url"
        value={text}
        placeholder={placeholder}
        aria-invalid={error || undefined}
        aria-describedby={error ? `${id}-error` : undefined}
        onChange={(e) => setText(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => e.key === "Enter" && commit()}
        className={cn(lineBox, error && "border-red")}
      />
      {error && (
        <p id={`${id}-error`} className="mt-1 text-sm text-red">
          {t(
            "Une adresse web, comme https://exemple.be : pas encore enregistrée.",
            "A web address, like https://example.com: not saved yet.",
          )}
        </p>
      )}
    </div>
  );
}

/** From when to when; end left empty for a single date, or marked ongoing. */
export function PeriodFields({
  value,
  onChange,
  optional,
}: {
  value: Period | undefined;
  onChange: (value: Period | undefined) => void;
  /** The form is complete without a period: the start says so too. */
  optional?: boolean;
}) {
  const startId = useId();
  const endId = useId();
  const present = value?.end === "present";
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      <div>
        <div className="mb-1 flex min-h-6 items-center justify-between gap-2">
          <label htmlFor={startId} className="text-sm font-medium text-ink-2">
            {t("Début", "Start")}
            {optional && <OptionalMark />}
          </label>
        </div>
        <MonthPicker
          id={startId}
          value={value?.start}
          placeholder={t("Mois ou année", "Month or year")}
          onChange={(start) =>
            onChange(
              start
                ? { start, ...(value?.end ? { end: value.end } : {}) }
                : undefined,
            )
          }
        />
      </div>
      <div>
        <div className="mb-1 flex min-h-6 items-center justify-between gap-2">
          <label htmlFor={endId} className="text-sm font-medium text-ink-2">
            {t("Fin", "End")}
            <OptionalMark />
          </label>
          <Checkbox
            checked={present}
            disabled={!value}
            onChange={(on) =>
              value &&
              onChange(
                on
                  ? { start: value.start, end: "present" }
                  : { start: value.start },
              )
            }
            label={
              <span className="whitespace-nowrap text-xs text-ink-2">
                {t("En cours", "Ongoing")}
              </span>
            }
          />
        </div>
        <MonthPicker
          id={endId}
          disabled={!value || present}
          value={value?.end}
          placeholder={t("Mois ou année", "Month or year")}
          onChange={(end) =>
            value &&
            onChange(end ? { start: value.start, end } : { start: value.start })
          }
        />
      </div>
    </div>
  );
}

/** Tools typed as "Canva, Excel, WordPress". */
export function TagsField({
  label,
  hint,
  value,
  onChange,
}: {
  label: string;
  hint?: ReactNode;
  value: string[] | undefined;
  onChange: (value: string[] | undefined) => void;
}) {
  const id = useId();
  const [text, setText] = useState((value ?? []).join(", "));
  const [error, setError] = useState("");
  useEffect(() => {
    setText((value ?? []).join(", "));
    setError("");
  }, [value]);
  const commit = () => {
    const tags = text
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    if (tags.length > 40) return setError(t("40 au plus.", "40 at most."));
    if (tags.some((tag) => tag.length > 60))
      return setError(
        t("60 caractères au plus par élément.", "60 characters at most each."),
      );
    setError("");
    if (tags.join("\n") !== (value ?? []).join("\n"))
      onChange(tags.length ? tags : undefined);
  };
  return (
    <div>
      <FieldLabel htmlFor={id} hint={hint}>
        {label}
      </FieldLabel>
      <input
        id={id}
        value={text}
        placeholder={t("Séparés par des virgules", "Separated by commas")}
        aria-invalid={Boolean(error) || undefined}
        onChange={(e) => setText(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => e.key === "Enter" && commit()}
        className={cn(lineBox, error && "border-red")}
      />
      {error && <p className="mt-1 text-sm text-red">{error}</p>}
    </div>
  );
}

const lines = (text: string) =>
  text
    .split("\n")
    .map((s) => s.trim())
    .filter(Boolean);

/**
 * A skill group's items, one per line. Side by side, line 3 in the first
 * language pairs with line 3 in the second language, preserving every other
 * language in the profile.
 */
export function ItemsField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: ProfileText[];
  onChange: (value: ProfileText[]) => void;
}) {
  const writing = useContext(WritingContext);
  const id = useId();
  const groupRef = useRef<HTMLDivElement>(null);
  const langs = writing.shown;
  const multi = writing.languages.length > 1;
  const side = langs.length > 1;
  const buildMap = () => {
    const out: Record<string, string> = {};
    for (const l of langs)
      out[l] = value.map((item) => tr(item, l, writing.languages)).join("\n");
    return out;
  };
  const [texts, setTexts] = useState<Record<string, string>>(buildMap);
  const [error, setError] = useState("");
  const shownKey = langs.join(",");
  // biome-ignore lint/correctness/useExhaustiveDependencies: sync when items or visible languages change
  useEffect(() => {
    setTexts(buildMap());
    setError("");
  }, [value, shownKey]);

  const commit = () => {
    let next: ProfileText[];
    if (langs.length === 2) {
      const [firstLang, secondLang] = langs;
      const a = lines(texts[firstLang] ?? "");
      const b = lines(texts[secondLang] ?? "");
      if (a.length !== b.length) {
        const ui = uiLang();
        const aName = langName(firstLang, ui);
        const bName = langName(secondLang, ui);
        return setError(
          t(
            `${a.length} ligne${a.length > 1 ? "s" : ""} en ${aName}, ${b.length} en ${bName} : il en faut autant, dans le même ordre.`,
            `${a.length} line${a.length === 1 ? "" : "s"} in ${aName}, ${b.length} in ${bName}: there must be as many, in the same order.`,
          ),
        );
      }
      const sameLength = a.length === value.length;
      next = a.map((itemA, i) => {
        const itemB = b[i];
        const base = sameLength ? value[i] : undefined;
        let updated = writeText(base, firstLang, itemA, writing.languages);
        updated = writeText(updated, secondLang, itemB, writing.languages);
        return updated ?? itemA;
      });
    } else {
      const active = langs[0];
      // Preserve multilingual entries by matching existing text first, then index only when count matches.
      const pool = new Map<string, ProfileText[]>();
      for (const old of value) {
        const key = tr(old, active, writing.languages);
        pool.set(key, [...(pool.get(key) ?? []), old]);
      }
      const nextLines = lines(texts[active] ?? "");
      const sameLength = nextLines.length === value.length;
      next = nextLines.map((item, i) => {
        const matched = pool.get(item)?.shift();
        if (matched !== undefined) return matched;
        const old = sameLength ? value[i] : undefined;
        if (old === undefined) return item;
        return writeText(old, active, item, writing.languages) ?? item;
      });
    }
    if (next.length > 60) return setError(t("60 au plus.", "60 at most."));
    setError("");
    if (JSON.stringify(next) !== JSON.stringify(value)) onChange(next);
  };

  return (
    <div ref={groupRef}>
      <FieldLabel
        htmlFor={`${id}-${langs[0]}`}
        hint={t("un par ligne", "one per line")}
      >
        {label}
      </FieldLabel>
      <div className={cn("grid gap-2", side && "sm:grid-cols-2")}>
        {langs.map((lang) => {
          const missing =
            multi &&
            value.some((item) => isMissingLang(item, lang, writing.languages));
          return (
            <div key={lang} className="relative">
              <textarea
                id={`${id}-${lang}`}
                lang={lang}
                spellCheck
                value={texts[lang] ?? ""}
                aria-label={
                  multi ? sideLabel(label, lang, missing) : undefined
                }
                data-missing={missing || undefined}
                aria-invalid={Boolean(error) || undefined}
                onChange={(e) => {
                  setTexts({ ...texts, [lang]: e.target.value });
                  if (error) setError("");
                }}
                onBlur={(e) => {
                  if (
                    !groupRef.current?.contains(e.relatedTarget as Node | null)
                  )
                    commit();
                }}
                className={cn(
                  areaBox,
                  "min-h-20",
                  multi && "pr-8",
                  missing && missingBox,
                  error && "border-red",
                )}
              />
              {multi && <LangTag lang={lang} missing={missing} />}
            </div>
          );
        })}
      </div>
      {error && <p className="mt-1 text-sm text-red">{error}</p>}
    </div>
  );
}

/** An entry's points, in order; each CV picks its own among them. */
export function BulletsField({
  value,
  onChange,
}: {
  value: Highlight[] | undefined;
  onChange: (value: Highlight[] | undefined) => void;
}) {
  const items = value ?? [];
  const itemsRef = useRef(items);
  itemsRef.current = items;
  const set = (next: Highlight[]) => onChange(next.length ? next : undefined);
  return (
    <div>
      <FieldLabel
        hint={t("chaque CV choisit les siens", "each CV picks its own")}
      >
        {t("Points", "Points")}
      </FieldLabel>
      <div className="flex flex-col gap-2">
        <SortableList
          items={items}
          getId={(h) => h.id}
          onMove={(a, b) => set(move(items, a, b))}
        >
          {(h, handle) => (
            <div className="group/row flex items-start gap-1.5 pb-2">
              <span
                {...handle}
                title={t("Glisser pour réordonner", "Drag to reorder")}
                className="mt-2 cursor-grab touch-none rounded-xs text-ink-3 opacity-50 group-hover/row:opacity-100 focus-visible:opacity-100"
              >
                <Icon name="grip" size="sm" />
              </span>
              <div className="min-w-0 flex-1">
                <TextField
                  label={`${t("Point", "Point")} ${items.indexOf(h) + 1}`}
                  hideLabel
                  multiline
                  value={h.text}
                  onChange={(text) =>
                    set(
                      items.map((x) =>
                        x.id === h.id ? { ...x, text: text ?? "" } : x,
                      ),
                    )
                  }
                />
              </div>
              <IconButton
                icon="trash"
                label={t("Supprimer ce point", "Delete this point")}
                size="sm"
                className="mt-0.5 pointer-fine:opacity-0 pointer-fine:group-hover/row:opacity-100 focus-visible:opacity-100"
                onClick={() => {
                  const index = items.findIndex((x) => x.id === h.id);
                  set(items.filter((x) => x.id !== h.id));
                  undoToast(t("Point supprimé", "Point deleted"), () => {
                    const current = itemsRef.current;
                    if (current.some((x) => x.id === h.id)) return;
                    const next = [...current];
                    next.splice(Math.min(index, next.length), 0, h);
                    set(next);
                  });
                }}
              />
            </div>
          )}
        </SortableList>
        <Button
          size="sm"
          variant="ghost"
          icon="plus"
          className="self-start"
          disabled={items.length >= 30}
          onClick={() =>
            set([...items, { id: newId(items.map((x) => x.id)), text: "" }])
          }
        >
          {t("Ajouter un point", "Add a point")}
        </Button>
      </div>
    </div>
  );
}
