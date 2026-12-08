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
import { labelsFor } from "@carnet/core/labels";
import type { Profile, Section } from "@carnet/core/profile";
import { tr } from "@carnet/core/text";
import { useEffect, useState } from "react";
import { focusField } from "~/components/editable";
import { Icon } from "~/components/icons";
import { type HandleProps, SortableList } from "~/components/sortable";
import { Checkbox } from "~/components/ui";
import { t } from "~/i18n";
import { scrollBehavior } from "~/lib/media";
import { newId } from "~/lib/store";
import type { CvDoc, Lang } from "~/lib/types";
import styles from "./panels.module.css";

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
  period: () => t("editor.dates"),
  place: () => t("common.place"),
  summary: () => t("common.description"),
  tags: () => t("common.tools"),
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
            title: own(`title:${SUMMARY}`, labelsFor(lang).summary),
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
              ? formatPeriod(entry.period, lang, labelsFor(lang).present)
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
      title={t("editor.dragToMove")}
      className={cn(styles.handle, className)}
    >
      <Icon name="grip" size="sm" />
    </span>
  );
}

function scrollToBlock(block: string) {
  document
    .querySelector(`.paper [data-block="${CSS.escape(block)}"]`)
    ?.scrollIntoView({ behavior: scrollBehavior(), block: "center" });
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
    row?.scrollIntoView({ block: "nearest", behavior: scrollBehavior() });
  }, [selected]);

  return (
    <div className={styles.outlineList}>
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
    <div className={cn(!section.on && styles.sectionDim)}>
      <div className={styles.outlineRow}>
        <Handle
          handle={handle}
          disabled={readOnly}
          className={styles.handleSection}
        />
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
          className={styles.sectionTitleBtn}
        >
          <span className={styles.clamp2}>
            {section.title || t("common.untitled")}
          </span>
          {section.entries.length > 0 && (
            <span className={styles.sectionCount}>
              {included.length}/{section.entries.length}
            </span>
          )}
        </button>
        {section.on && section.entries.length > 0 && (
          <button
            type="button"
            aria-label={folded ? t("editor.expand") : t("editor.collapse")}
            aria-expanded={!folded}
            onClick={() => toggleOpen(key)}
            className={styles.chevron}
          >
            <Icon name={folded ? "chevronRight" : "chevronDown"} size="sm" />
          </button>
        )}
      </div>
      {section.on && section.kind === "summary" && (
        <p className={styles.summaryNote}>{t("editor.tailorItOnThePage")}</p>
      )}
      {section.on && !folded && section.entries.length > 0 && (
        <div className={styles.nested}>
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
            <div key={entry.id} className={styles.excludedEntry}>
              <Checkbox
                checked={false}
                disabled={readOnly}
                label={
                  <>
                    <span className={styles.clamp2}>
                      {entry.label || t("common.untitled")}
                    </span>
                    {entry.sub && (
                      <span className={styles.entrySubExcluded}>
                        {entry.sub}
                      </span>
                    )}
                  </>
                }
                className={styles.flexCheck}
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
          styles.outlineRow,
          styles.outlineRowCompact,
          selected && styles.outlineRowSelected,
        )}
        onMouseEnter={() => setHighlight(block)}
        onMouseLeave={() => setHighlight(null)}
      >
        <Handle
          handle={handle}
          disabled={readOnly}
          className={styles.handleEntry}
        />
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
          className={styles.entryBtn}
          title={entry.sub ? `${entry.label} · ${entry.sub}` : entry.label}
        >
          <span className={styles.clamp2}>
            {entry.label || (
              <em className={styles.faint}>{t("common.untitled")}</em>
            )}
          </span>
          {entry.sub && <span className={styles.entrySub}>{entry.sub}</span>}
        </button>
        {hasDetails && (
          <button
            type="button"
            aria-label={expanded ? t("editor.collapse") : t("editor.expand")}
            aria-expanded={expanded}
            onClick={toggle}
            className={styles.chevron}
          >
            <Icon name={expanded ? "chevronDown" : "chevronRight"} size="sm" />
          </button>
        )}
      </div>
      {expanded && hasDetails && (
        <div className={styles.nestedBullets}>
          {entry.lines.length > 0 && (
            <div className={styles.linePills}>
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
                    styles.linePill,
                    line.hidden && styles.linePillHidden,
                  )}
                  title={
                    line.hidden
                      ? t("editor.showThisLine")
                      : t("editor.hideThisLine")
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
              <div className={styles.outlineBulletRow}>
                <Handle
                  handle={bulletHandle}
                  disabled={readOnly}
                  className={styles.handleEntry}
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
                  className={styles.bulletBtn}
                >
                  {bullet.label || (
                    <em className={styles.faint}>{t("editor.emptyPoint")}</em>
                  )}
                </button>
                {(bullet.local || bullet.adapted) && (
                  <span className={styles.bulletBadgeWrap}>
                    <span
                      title={
                        bullet.local
                          ? t("editor.onlyInThisCv")
                          : t("editor.wordingAdaptedForThisCv")
                      }
                      className={cn(
                        styles.bulletBadge,
                        bullet.local
                          ? styles.bulletBadgeLocal
                          : styles.bulletBadgeAdapted,
                      )}
                    >
                      {bullet.local ? "CV" : t("editor.adapted")}
                    </span>
                  </span>
                )}
              </div>
            )}
          </SortableList>
          {excluded.map((bullet) => (
            <div key={bullet.id} className={styles.excludedBullet}>
              <Checkbox
                checked={false}
                disabled={readOnly}
                className={styles.flexCheck}
                label={<span className={styles.clamp2}>{bullet.label}</span>}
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
              title={t("editor.thePointWillExistIn")}
              className={styles.addBulletBtn}
            >
              <span className={styles.addBulletIcon}>
                <Icon name="plus" size="sm" />
              </span>
              {t("profile.addAPoint")}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
