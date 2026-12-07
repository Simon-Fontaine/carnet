/**
 * Sortable item cards and field bodies for entries and skills sections of
 * the profile editor, plus shared profile-editing helpers.
 */
import { cn } from "@carnet/core/cn";
import { move } from "@carnet/core/cv";
import type {
  EntriesSection,
  Entry,
  Period,
  Place,
  Profile,
  ProfileText,
  SkillGroup,
  SkillsSection,
} from "@carnet/core/profile";
import { tr } from "@carnet/core/text";
import { type ReactNode, useContext, useId } from "react";
import { Icon } from "~/components/icons";
import { undoToast } from "~/components/overlays";
import { type HandleProps, SortableList } from "~/components/sortable";
import { Button, IconButton } from "~/components/ui";
import { t, uiLang } from "~/i18n";
import { presetOf, type SectionPreset } from "~/lib/section-presets";
import {
  BulletsField,
  ItemsField,
  missingLangs,
  PeriodFields,
  TagsField,
  TextField,
  UrlField,
  type Writing,
  WritingContext,
} from "./fields";

/** Change the profile: `change` receives a copy to change in place. */
export type Update = (change: (profile: Profile) => void) => void;

/** What the sections share: where they are and what is open (multi-open Set). */
export interface SectionState {
  update: Update;
  open: ReadonlySet<string>;
  toggleOpen: (key: string) => void;
  openItem: (key: string) => void;
  /** The item just added, to focus. */
  fresh: string | null;
  setFresh: (key: string | null) => void;
}

/** Set or remove an optional field. */
export function assign<T extends object, K extends keyof T>(
  target: T,
  key: K,
  value: T[K] | undefined,
) {
  if (value === undefined) delete target[key];
  else target[key] = value;
}

/** City and country together; nothing when both are empty. */
export function placeOf(
  city: ProfileText | undefined,
  country: ProfileText | undefined,
): Place | undefined {
  if (!city && !country) return undefined;
  return { city: city ?? "", ...(country ? { country } : {}) };
}

/** The text as the editor shows it in a title or a list. */
export const shownIn = (writing: Writing) => (text: ProfileText | undefined) =>
  tr(
    text,
    writing.shown.includes(uiLang()) ? uiLang() : writing.shown[0],
    writing.languages,
  );

export const entryTexts = (e: Entry) => [
  e.title,
  e.subtitle,
  e.note,
  e.summary,
  e.location?.city,
  e.location?.country,
  ...(e.highlights ?? []).map((h) => h.text),
];

export const groupTexts = (g: SkillGroup) => [g.name, ...g.items];

const untranslatedIn = (
  texts: (ProfileText | undefined)[],
  targets: readonly string[],
) => texts.some((text) => missingLangs(text, targets).length > 0);

const genericLabels: NonNullable<SectionPreset["labels"]> = {
  title: "preset.generic.title",
  subtitle: "preset.generic.subtitle",
};

function ItemCard({
  id,
  title,
  subtitle,
  handle,
  open,
  onToggle,
  untranslated,
  children,
}: {
  /** "section:item", for the way to what is left to translate. */
  id: string;
  title: string;
  subtitle: string;
  handle: HandleProps;
  open: boolean;
  onToggle: () => void;
  /** Side by side, a text in it still lacks a language. */
  untranslated: boolean;
  children: ReactNode;
}) {
  const body = useId();
  return (
    <div
      data-item={id}
      className={cn(
        "rounded-lg border bg-surface transition-shadow",
        open ? "border-line-strong shadow-md" : "border-line shadow-sm",
      )}
    >
      <div className="group/row flex items-center gap-2 px-3 py-2">
        <span
          {...handle}
          title={t("profile.dragToReorder")}
          className="flex size-6 shrink-0 cursor-grab touch-none items-center justify-center rounded-xs text-ink-3 opacity-50 group-hover/row:opacity-100 hover:bg-hover hover:text-ink focus-visible:opacity-100 active:cursor-grabbing"
        >
          <Icon name="grip" size="sm" />
        </span>
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={open}
          aria-controls={body}
          className="flex min-w-0 flex-1 items-center gap-2 py-0.5 text-left"
        >
          <span className="min-w-0 flex-1">
            <span className="block truncate font-medium">
              {title || (
                <em className="font-normal text-ink-3">
                  {t("common.untitled")}
                </em>
              )}
            </span>
            {subtitle && (
              <span className="block truncate text-sm text-ink-3">
                {subtitle}
              </span>
            )}
          </span>
          {untranslated && (
            <span className="shrink-0 rounded-full bg-amber-soft px-2 py-0.5 text-xs font-medium text-amber">
              {t("profile.toTranslate2")}
            </span>
          )}
          <Icon
            name={open ? "chevronDown" : "chevronRight"}
            size="sm"
            className="shrink-0 text-ink-3"
          />
        </button>
      </div>
      {open && (
        <div
          id={body}
          className="flex flex-col gap-4 border-t border-line px-4 py-4"
        >
          {children}
        </div>
      )}
    </div>
  );
}

/** Move and delete, at the bottom of an open card (no dragging needed). */
function CardFooter({
  index,
  count,
  onMove,
  onRemove,
}: {
  index: number;
  count: number;
  onMove: (to: number) => void;
  onRemove: () => void;
}) {
  return (
    <div className="flex items-center gap-1 border-t border-line pt-3">
      <IconButton
        icon="moveUp"
        size="sm"
        label={t("profile.moveUp")}
        disabled={index === 0}
        onClick={() => onMove(index - 1)}
      />
      <IconButton
        icon="moveDown"
        size="sm"
        label={t("profile.moveDown")}
        disabled={index === count - 1}
        onClick={() => onMove(index + 1)}
      />
      <Button
        size="sm"
        variant="danger"
        icon="trash"
        className="ml-auto"
        onClick={onRemove}
      >
        {t("common.delete")}
      </Button>
    </div>
  );
}

const month = (value: string) =>
  /^\d{4}-\d{2}$/.test(value)
    ? `${value.slice(5)}/${value.slice(0, 4)}`
    : value;

function periodLabel(period: Period | undefined) {
  if (!period) return "";
  if (!period.end) return month(period.start);
  return `${month(period.start)} – ${period.end === "present" ? t("profile.present") : month(period.end)}`;
}

function Nothing({ children }: { children: ReactNode }) {
  return (
    <p className="rounded-lg border border-dashed border-line px-4 py-5 text-center text-sm text-ink-3">
      {children}
    </p>
  );
}

function findEntries(profile: Profile, id: string) {
  const section = profile.sections.find((s) => s.id === id);
  return section?.kind === "entries" ? section : undefined;
}

function EntryFields({
  entry,
  preset,
  change,
  autoFocus,
}: {
  entry: Entry;
  preset: SectionPreset | undefined;
  change: (recipe: (entry: Entry) => void) => void;
  autoFocus: boolean;
}) {
  const labels = preset?.labels ?? genericLabels;
  return (
    <>
      <TextField
        label={t(labels.title)}
        value={entry.title}
        autoFocus={autoFocus}
        onChange={(title) =>
          change((e) => {
            e.title = title ?? "";
          })
        }
      />
      <TextField
        label={t(labels.note ?? "preset.generic.note")}
        hint={t("profile.inItalicsAfterTheTitle")}
        value={entry.note}
        onChange={(note) => change((e) => assign(e, "note", note))}
      />
      <TextField
        label={t(labels.subtitle)}
        value={entry.subtitle}
        onChange={(subtitle) => change((e) => assign(e, "subtitle", subtitle))}
      />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <UrlField
          label={t("profile.link")}
          hint={t("profile.onTheOrganisationsName")}
          value={entry.url}
          onChange={(url) => change((e) => assign(e, "url", url))}
        />
        {(preset?.repository || entry.repository) && (
          <UrlField
            label={t("privacy.source.heading")}
            value={entry.repository}
            onChange={(url) => change((e) => assign(e, "repository", url))}
          />
        )}
      </div>
      <PeriodFields
        value={entry.period}
        onChange={(period) => change((e) => assign(e, "period", period))}
      />
      <div className="flex flex-col gap-4">
        <TextField
          label={t("common.city")}
          maxLength={80}
          value={entry.location?.city}
          onChange={(city) =>
            change((e) =>
              assign(e, "location", placeOf(city, e.location?.country)),
            )
          }
        />
        <TextField
          label={t("profile.country")}
          maxLength={80}
          value={entry.location?.country}
          onChange={(country) =>
            change((e) =>
              assign(e, "location", placeOf(e.location?.city, country)),
            )
          }
        />
      </div>
      <TextField
        label={t("common.description")}
        multiline
        value={entry.summary}
        onChange={(summary) => change((e) => assign(e, "summary", summary))}
      />
      <BulletsField
        value={entry.highlights}
        onChange={(highlights) =>
          change((e) => assign(e, "highlights", highlights))
        }
      />
      <TagsField
        label={t("profile.toolsAndTechnologies")}
        hint={t("profile.inItalicsUnderTheTitle")}
        value={entry.tags}
        onChange={(tags) => change((e) => assign(e, "tags", tags))}
      />
    </>
  );
}

export function EntriesBody({
  section,
  state,
}: {
  section: EntriesSection;
  state: SectionState;
}) {
  const writing = useContext(WritingContext);
  const shown = shownIn(writing);
  const preset = presetOf(section);
  const sid = section.id;
  const entries = section.entries;
  const { update, open, toggleOpen, fresh, setFresh } = state;

  const change = (id: string) => (recipe: (entry: Entry) => void) =>
    update((p) => {
      const entry = findEntries(p, sid)?.entries.find((e) => e.id === id);
      if (entry) recipe(entry);
    });
  const reorder = (from: number, to: number) =>
    update((p) => {
      const s = findEntries(p, sid);
      if (s) s.entries = move(s.entries, from, to);
    });
  const remove = (entry: Entry) => {
    const index = entries.findIndex((e) => e.id === entry.id);
    update((p) => {
      const s = findEntries(p, sid);
      if (s) s.entries = s.entries.filter((e) => e.id !== entry.id);
    });
    undoToast(t("profile.itemDeletedFromTheProfile"), () =>
      update((p) => {
        const s = findEntries(p, sid);
        if (s && !s.entries.some((e) => e.id === entry.id))
          s.entries.splice(index, 0, entry);
      }),
    );
  };

  return (
    <div className="flex flex-col">
      {entries.length === 0 && (
        <Nothing>{t("profile.nothingYetAddTheMost")}</Nothing>
      )}
      <SortableList items={entries} getId={(e) => e.id} onMove={reorder}>
        {(entry, handle) => {
          const key = `${sid}:${entry.id}`;
          const index = entries.indexOf(entry);
          return (
            <div className="pb-2">
              <ItemCard
                id={key}
                title={shown(entry.title)}
                subtitle={[shown(entry.subtitle), periodLabel(entry.period)]
                  .filter(Boolean)
                  .join(" · ")}
                handle={handle}
                untranslated={
                  writing.languages.length > 1 &&
                  untranslatedIn(entryTexts(entry), writing.languages)
                }
                open={open.has(key)}
                onToggle={() => {
                  setFresh(null);
                  toggleOpen(key);
                }}
              >
                <EntryFields
                  entry={entry}
                  preset={preset}
                  change={change(entry.id)}
                  autoFocus={fresh === key}
                />
                <CardFooter
                  index={index}
                  count={entries.length}
                  onMove={(to) => reorder(index, to)}
                  onRemove={() => remove(entry)}
                />
              </ItemCard>
            </div>
          );
        }}
      </SortableList>
    </div>
  );
}

function findGroups(profile: Profile, id: string) {
  const section = profile.sections.find((s) => s.id === id);
  return section?.kind === "skills" ? section : undefined;
}

export function SkillsBody({
  section,
  state,
}: {
  section: SkillsSection;
  state: SectionState;
}) {
  const writing = useContext(WritingContext);
  const shown = shownIn(writing);
  const labels = presetOf(section)?.group ?? {
    name: "preset.skills.groupName" as const,
    items: "preset.skills.groupItems" as const,
  };
  const sid = section.id;
  const groups = section.groups;
  const { update, open, toggleOpen, fresh, setFresh } = state;

  const change = (id: string, recipe: (group: SkillGroup) => void) =>
    update((p) => {
      const group = findGroups(p, sid)?.groups.find((g) => g.id === id);
      if (group) recipe(group);
    });
  const reorder = (from: number, to: number) =>
    update((p) => {
      const s = findGroups(p, sid);
      if (s) s.groups = move(s.groups, from, to);
    });
  const remove = (group: SkillGroup) => {
    const index = groups.findIndex((g) => g.id === group.id);
    update((p) => {
      const s = findGroups(p, sid);
      if (s) s.groups = s.groups.filter((g) => g.id !== group.id);
    });
    undoToast(t("profile.groupDeletedFromTheProfile"), () =>
      update((p) => {
        const s = findGroups(p, sid);
        if (s && !s.groups.some((g) => g.id === group.id))
          s.groups.splice(index, 0, group);
      }),
    );
  };

  return (
    <div className="flex flex-col">
      {groups.length === 0 && (
        <Nothing>{t("profile.nothingYetOnTheCv")}</Nothing>
      )}
      <SortableList items={groups} getId={(g) => g.id} onMove={reorder}>
        {(group, handle) => {
          const key = `${sid}:${group.id}`;
          const index = groups.indexOf(group);
          return (
            <div className="pb-2">
              <ItemCard
                id={key}
                title={shown(group.name)}
                subtitle={group.items.map(shown).join(", ")}
                handle={handle}
                untranslated={
                  writing.languages.length > 1 &&
                  untranslatedIn(groupTexts(group), writing.languages)
                }
                open={open.has(key)}
                onToggle={() => {
                  setFresh(null);
                  toggleOpen(key);
                }}
              >
                <TextField
                  label={t(labels.name)}
                  value={group.name}
                  autoFocus={fresh === key}
                  onChange={(name) =>
                    change(group.id, (g) => {
                      g.name = name ?? "";
                    })
                  }
                />
                <ItemsField
                  label={t(labels.items)}
                  value={group.items}
                  onChange={(items) =>
                    change(group.id, (g) => {
                      g.items = items;
                    })
                  }
                />
                <CardFooter
                  index={index}
                  count={groups.length}
                  onMove={(to) => reorder(index, to)}
                  onRemove={() => remove(group)}
                />
              </ItemCard>
            </div>
          );
        }}
      </SortableList>
    </div>
  );
}
