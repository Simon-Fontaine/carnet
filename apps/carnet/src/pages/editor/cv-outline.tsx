/**
 * The CV's plan: what is on the page and in which order. Tick to include,
 * drag the handle (or use the keyboard) to reorder. What the CV doesn't use
 * is listed, unticked, under the rest.
 */
import { cn } from "@carnet/core/cn";
import {
  availableIds,
  bulletKey,
  type CvEntry,
  cvEdit,
  type EntryLine,
  includedBullets,
  includedEntries,
  isLocal,
  normalizeSections,
  SUMMARY,
} from "@carnet/core/cv";
import { formatPeriod } from "@carnet/core/format";
import { docLabels } from "@carnet/core/labels";
import type { Profile, Section } from "@carnet/core/profile";
import { tr } from "@carnet/core/text";
import { useEffect, useState } from "react";
import { focusField } from "~/components/editable";
import { Icon } from "~/components/icons";
import { type HandleProps, SortableList } from "~/components/sortable";
import { Checkbox } from "~/components/ui";
import { t } from "~/i18n";
import { newId } from "~/lib/store";
import type { CvDoc, Lang } from "~/lib/types";

type Update = (change: (doc: CvDoc) => CvDoc, coalesce?: string) => void;

interface OutlineBullet {
  id: string;
  label: string;
  included: boolean;
  local: boolean;
  adapted: boolean;
}

interface OutlineLine {
  line: EntryLine;
  label: string;
  hidden: boolean;
}

interface OutlineEntry {
  id: string;
  label: string;
  sub: string;
  included: boolean;
  bullets: OutlineBullet[];
  lines: OutlineLine[];
}

interface OutlineSection {
  id: string;
  kind: "summary" | Section["kind"];
  title: string;
  on: boolean;
  entries: OutlineEntry[];
}

const lineLabels: Record<EntryLine, () => string> = {
  period: () => t("Dates", "Dates"),
  place: () => t("Lieu", "Place"),
  summary: () => t("Description", "Description"),
  tags: () => t("Outils", "Tools"),
};

/** The plan of a CV: its sections in order, with what each includes. */
function outline(doc: CvDoc, profile: Profile, lang: Lang): OutlineSection[] {
  const own = (key: string, base: string) => doc.text[key]?.[lang] ?? base;
  return normalizeSections(doc.sections, profile).flatMap(
    (cvSection): OutlineSection[] => {
      const sid = cvSection.id;
      const on = cvSection.on;
      if (sid === SUMMARY)
        return [
          {
            id: sid,
            kind: "summary",
            title: own(`title:${SUMMARY}`, docLabels[lang].summary),
            on,
            entries: [],
          },
        ];
      const section = profile.sections.find((s) => s.id === sid);
      if (!section) return [];
      const title = own(`title:${sid}`, tr(section.title, lang));
      if (section.kind === "text")
        return [{ id: sid, kind: "text", title, on, entries: [] }];

      const included = includedEntries(cvSection, profile);
      const ids = included.map((e) => e.id);
      const rows: { cv: CvEntry; included: boolean }[] = [
        ...included.map((cv) => ({ cv, included: true })),
        ...availableIds(section)
          .filter((id) => !ids.includes(id))
          .map((id) => ({ cv: { id }, included: false })),
      ];
      const entries = rows.map(({ cv, included }): OutlineEntry => {
        const key = (field: string) => `${sid}:${cv.id}:${field}`;
        if (section.kind === "skills") {
          const group = section.groups.find((g) => g.id === cv.id);
          return {
            id: cv.id,
            label: own(key("name"), tr(group?.name, lang)),
            sub: own(
              key("items"),
              (group?.items ?? []).map((item) => tr(item, lang)).join(", "),
            ),
            included,
            bullets: [],
            lines: [],
          };
        }
        const entry = section.entries.find((e) => e.id === cv.id);
        const highlights = entry?.highlights ?? [];
        const used = included ? includedBullets(doc, sid, cv, profile) : [];
        const bullets: OutlineBullet[] = [
          ...used.map((id) => {
            const base = tr(highlights.find((h) => h.id === id)?.text, lang);
            const text = own(bulletKey(sid, cv.id, id), base);
            return {
              id,
              label: text,
              included: true,
              local: isLocal(id),
              adapted: !isLocal(id) && text !== base,
            };
          }),
          ...highlights
            .filter((h) => !used.includes(h.id))
            .map((h) => ({
              id: h.id,
              label: tr(h.text, lang),
              included: false,
              local: false,
              adapted: false,
            })),
        ];
        const hide = new Set(cv.hide ?? []);
        const has: Record<EntryLine, boolean> = {
          period: Boolean(entry?.period),
          place: Boolean(entry?.location),
          summary: Boolean(tr(entry?.summary, lang)),
          tags: Boolean(entry?.tags?.length),
        };
        const lines = (Object.keys(has) as EntryLine[])
          .filter((line) => has[line])
          .map((line) => ({
            line,
            label: lineLabels[line](),
            hidden: hide.has(line),
          }));
        return {
          id: cv.id,
          label: own(key("title"), tr(entry?.title, lang)),
          sub:
            tr(entry?.subtitle, lang) ||
            (entry?.period
              ? formatPeriod(entry.period, lang, docLabels[lang].present)
              : ""),
          included,
          bullets: included ? bullets : [],
          lines: included ? lines : [],
        };
      });
      return [{ id: sid, kind: section.kind, title, on, entries }];
    },
  );
}

/** In the gutter left of its row, so it takes no room from the titles. */
function Handle({
  handle,
  disabled,
  className,
}: {
  handle: HandleProps;
  disabled?: boolean;
  /** Level with the row's first line. */
  className: string;
}) {
  if (disabled) return null;
  return (
    <span
      {...handle}
      title={t("Glisser pour déplacer", "Drag to move")}
      className={cn(
        "absolute right-full mr-0.5 flex h-[1lh] w-3.5 cursor-grab touch-none items-center justify-center rounded-xs text-ink-3 opacity-0 transition-opacity group-hover/row:opacity-100 hover:text-ink focus-visible:opacity-100 active:cursor-grabbing pointer-coarse:opacity-60",
        className,
      )}
    >
      <Icon name="grip" size="sm" />
    </span>
  );
}

const chevron =
  "flex h-[1lh] w-6 shrink-0 items-center justify-center rounded-xs text-ink-3 hover:text-ink";

function scrollToBlock(block: string) {
  document
    .querySelector(`.paper [data-block="${CSS.escape(block)}"]`)
    ?.scrollIntoView({ behavior: "smooth", block: "center" });
}

export function CvOutline({
  doc,
  profile,
  lang,
  update,
  readOnly,
  selected,
  setHighlight,
}: {
  doc: CvDoc;
  profile: Profile;
  lang: Lang;
  update: Update;
  readOnly: boolean;
  selected: string | null;
  setHighlight: (block: string | null) => void;
}) {
  const sections = outline(doc, profile, lang);
  // Folded sections and unfolded entries.
  const [open, setOpen] = useState<Set<string>>(new Set());
  const toggleOpen = (key: string) =>
    setOpen((s) => {
      const next = new Set(s);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  // The entry being edited on the page opens in the plan.
  useEffect(() => {
    if (!selected?.includes(":") || selected.startsWith("section:")) return;
    setOpen((s) => (s.has(selected) ? s : new Set(s).add(selected)));
    const row = document.querySelector(`[data-row="${CSS.escape(selected)}"]`);
    row?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [selected]);

  return (
    <div className="flex flex-col gap-1 py-3 pr-3 pl-4">
      <SortableList
        items={sections}
        getId={(s) => s.id}
        disabled={readOnly}
        onMove={(from, to) =>
          update((d) => cvEdit.moveSection(d, profile, from, to))
        }
      >
        {(section, handle) => (
          <SectionRow
            section={section}
            handle={handle}
            profile={profile}
            lang={lang}
            update={update}
            readOnly={readOnly}
            open={open}
            toggleOpen={toggleOpen}
            selected={selected}
            setHighlight={setHighlight}
          />
        )}
      </SortableList>
    </div>
  );
}

function SectionRow({
  section,
  handle,
  profile,
  lang,
  update,
  readOnly,
  open,
  toggleOpen,
  selected,
  setHighlight,
}: {
  section: OutlineSection;
  handle: HandleProps;
  profile: Profile;
  lang: Lang;
  update: Update;
  readOnly: boolean;
  open: Set<string>;
  toggleOpen: (key: string) => void;
  selected: string | null;
  setHighlight: (block: string | null) => void;
}) {
  const sid = section.id;
  const key = `section:${sid}`;
  const folded = open.has(key);
  const included = section.entries.filter((e) => e.included);
  const others = section.entries.filter((e) => !e.included);
  return (
    <div className={cn(!section.on && "opacity-70")}>
      <div className="group/row relative flex items-start gap-2 rounded-md px-1.5 py-1.5 hover:bg-hover">
        <Handle handle={handle} disabled={readOnly} className="top-1.5" />
        <Checkbox
          checked={section.on}
          disabled={readOnly}
          label={<span className="sr-only">{section.title}</span>}
          onChange={(on) =>
            update((d) => cvEdit.setSection(d, profile, sid, on))
          }
        />
        <button
          type="button"
          onClick={() => {
            if (section.on)
              scrollToBlock(
                section.kind === "summary" ? "summary" : `section:${sid}`,
              );
            if (section.on && section.entries.length) toggleOpen(key);
          }}
          className="flex min-w-0 flex-1 items-baseline gap-1.5 text-left font-semibold"
        >
          <span className="line-clamp-2">
            {section.title || t("Sans titre", "Untitled")}
          </span>
          {section.entries.length > 0 && (
            <span className="shrink-0 text-xs font-normal text-ink-3 tabular-nums">
              {included.length}/{section.entries.length}
            </span>
          )}
        </button>
        {section.on && section.entries.length > 0 && (
          <button
            type="button"
            aria-label={
              folded ? t("Déplier", "Expand") : t("Replier", "Collapse")
            }
            aria-expanded={!folded}
            onClick={() => toggleOpen(key)}
            className={chevron}
          >
            <Icon name={folded ? "chevronRight" : "chevronDown"} size="sm" />
          </button>
        )}
      </div>
      {section.on && section.kind === "summary" && (
        <p className="mb-2 ml-7.5 pr-1.5 text-sm text-ink-3">
          {t(
            "À adapter sur la page, pour cette offre.",
            "Tailor it on the page for this offer.",
          )}
        </p>
      )}
      {section.on && !folded && section.entries.length > 0 && (
        <div className="mb-2 ml-3.5 border-l border-line">
          <SortableList
            items={included}
            getId={(e) => e.id}
            disabled={readOnly}
            onMove={(from, to) =>
              update((d) => cvEdit.moveEntry(d, profile, sid, from, to))
            }
          >
            {(entry, entryHandle) => (
              <EntryRow
                sectionId={sid}
                skills={section.kind === "skills"}
                entry={entry}
                handle={entryHandle}
                profile={profile}
                lang={lang}
                update={update}
                readOnly={readOnly}
                expanded={open.has(`${sid}:${entry.id}`)}
                toggle={() => toggleOpen(`${sid}:${entry.id}`)}
                selected={selected === `${sid}:${entry.id}`}
                setHighlight={setHighlight}
              />
            )}
          </SortableList>
          {others.map((entry) => (
            <div
              key={entry.id}
              className="flex rounded-md px-1.5 py-1 text-ink-3 hover:bg-hover hover:text-ink-2"
            >
              <Checkbox
                checked={false}
                disabled={readOnly}
                label={
                  <>
                    <span className="line-clamp-2">
                      {entry.label || t("Sans titre", "Untitled")}
                    </span>
                    {entry.sub && (
                      <span className="line-clamp-1 text-sm">{entry.sub}</span>
                    )}
                  </>
                }
                className="min-w-0 flex-1"
                onChange={() =>
                  update((d) =>
                    cvEdit.setEntry(d, profile, sid, entry.id, true),
                  )
                }
              />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function EntryRow({
  sectionId,
  skills,
  entry,
  handle,
  profile,
  lang,
  update,
  readOnly,
  expanded,
  toggle,
  selected,
  setHighlight,
}: {
  sectionId: string;
  skills: boolean;
  entry: OutlineEntry;
  handle: HandleProps;
  profile: Profile;
  lang: Lang;
  update: Update;
  readOnly: boolean;
  expanded: boolean;
  toggle: () => void;
  selected: boolean;
  setHighlight: (block: string | null) => void;
}) {
  const sid = sectionId;
  const block = `${sid}:${entry.id}`;
  const included = entry.bullets.filter((b) => b.included);
  const excluded = entry.bullets.filter((b) => !b.included);
  const hasDetails = !skills;
  const addBullet = () => {
    const id = `x-${newId()}`;
    update((d) => cvEdit.addBullet(d, profile, sid, entry.id, lang, id));
    focusField(bulletKey(sid, entry.id, id));
  };
  return (
    <div data-row={block}>
      {/* biome-ignore lint/a11y/noStaticElementInteractions: hovering a row only highlights its block on the page */}
      <div
        className={cn(
          "group/row relative flex items-start gap-2 rounded-md px-1.5 py-1 transition-colors",
          selected ? "bg-accent-soft" : "hover:bg-hover",
        )}
        onMouseEnter={() => setHighlight(block)}
        onMouseLeave={() => setHighlight(null)}
      >
        <Handle handle={handle} disabled={readOnly} className="top-1" />
        <Checkbox
          checked
          disabled={readOnly}
          label={<span className="sr-only">{entry.label}</span>}
          onChange={() =>
            update((d) => cvEdit.setEntry(d, profile, sid, entry.id, false))
          }
        />
        <button
          type="button"
          onClick={() => {
            scrollToBlock(block);
            if (hasDetails && !expanded) toggle();
          }}
          className="min-w-0 flex-1 text-left"
          title={entry.sub ? `${entry.label} · ${entry.sub}` : entry.label}
        >
          <span className="line-clamp-2">
            {entry.label || (
              <em className="text-ink-3">{t("Sans titre", "Untitled")}</em>
            )}
          </span>
          {entry.sub && (
            <span className="line-clamp-1 text-sm text-ink-3">{entry.sub}</span>
          )}
        </button>
        {hasDetails && (
          <button
            type="button"
            aria-label={
              expanded ? t("Replier", "Collapse") : t("Déplier", "Expand")
            }
            aria-expanded={expanded}
            onClick={toggle}
            className={chevron}
          >
            <Icon name={expanded ? "chevronDown" : "chevronRight"} size="sm" />
          </button>
        )}
      </div>
      {expanded && hasDetails && (
        <div className="mb-1.5 ml-3.5 border-l border-line">
          {entry.lines.length > 0 && (
            <div className="my-1.5 flex flex-wrap gap-1 px-1.5">
              {entry.lines.map((line) => (
                <button
                  key={line.line}
                  type="button"
                  disabled={readOnly}
                  aria-pressed={!line.hidden}
                  onClick={() =>
                    update((d) =>
                      cvEdit.setLine(
                        d,
                        profile,
                        sid,
                        entry.id,
                        line.line,
                        !line.hidden,
                      ),
                    )
                  }
                  className={cn(
                    "h-6 rounded-full border px-2 text-xs transition-colors",
                    line.hidden
                      ? "border-dashed border-line-strong text-ink-3 line-through"
                      : "border-line bg-surface text-ink-2 hover:border-line-strong",
                  )}
                  title={
                    line.hidden
                      ? t("Afficher cette ligne", "Show this line")
                      : t("Masquer cette ligne", "Hide this line")
                  }
                >
                  {line.label}
                </button>
              ))}
            </div>
          )}
          <SortableList
            items={included}
            getId={(b) => b.id}
            disabled={readOnly}
            onMove={(from, to) =>
              update((d) =>
                cvEdit.moveBullet(d, profile, sid, entry.id, from, to),
              )
            }
          >
            {(bullet, bulletHandle) => (
              <div className="group/row relative flex items-start gap-2 rounded-md px-1.5 py-1 text-sm hover:bg-hover">
                <Handle
                  handle={bulletHandle}
                  disabled={readOnly}
                  className="top-1"
                />
                <Checkbox
                  checked
                  disabled={readOnly}
                  label={<span className="sr-only">{bullet.label}</span>}
                  onChange={() =>
                    update((d) =>
                      cvEdit.removeBullet(d, profile, sid, entry.id, bullet.id),
                    )
                  }
                />
                <button
                  type="button"
                  onClick={() =>
                    focusField(bulletKey(sid, entry.id, bullet.id))
                  }
                  className="line-clamp-2 min-w-0 flex-1 text-left text-ink-2"
                >
                  {bullet.label || (
                    <em className="text-ink-3">
                      {t("Point vide", "Empty point")}
                    </em>
                  )}
                </button>
                {(bullet.local || bullet.adapted) && (
                  <span className="flex h-[1lh] shrink-0 items-center">
                    <span
                      title={
                        bullet.local
                          ? t("Existe seulement dans ce CV", "Only in this CV")
                          : t(
                              "Texte adapté pour ce CV",
                              "Wording adapted for this CV",
                            )
                      }
                      className={cn(
                        "rounded-xs px-1 text-2xs font-semibold",
                        bullet.local
                          ? "bg-violet-soft text-violet"
                          : "bg-accent-soft text-accent",
                      )}
                    >
                      {bullet.local ? "CV" : t("adapté", "adapted")}
                    </span>
                  </span>
                )}
              </div>
            )}
          </SortableList>
          {excluded.map((bullet) => (
            <div
              key={bullet.id}
              className="flex rounded-md px-1.5 py-1 text-sm text-ink-3 hover:bg-hover"
            >
              <Checkbox
                checked={false}
                disabled={readOnly}
                className="min-w-0 flex-1"
                label={<span className="line-clamp-2">{bullet.label}</span>}
                onChange={() =>
                  update((d) =>
                    cvEdit.setBullet(
                      d,
                      profile,
                      sid,
                      entry.id,
                      bullet.id,
                      true,
                    ),
                  )
                }
              />
            </div>
          ))}
          {!readOnly && (
            <button
              type="button"
              onClick={addBullet}
              title={t(
                "Le point n'existera que dans ce CV",
                "The point will exist in this CV only",
              )}
              className="flex w-full items-start gap-2 rounded-md px-1.5 py-1 text-left text-sm text-ink-3 transition-colors hover:bg-hover hover:text-ink"
            >
              <span className="flex h-[1lh] w-4 shrink-0 items-center justify-center">
                <Icon name="plus" size="sm" />
              </span>
              {t("Ajouter un point", "Add a point")}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
