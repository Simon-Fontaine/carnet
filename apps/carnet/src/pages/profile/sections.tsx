/**
 * The profile's sections: lists of entries (experience, education…), groups
 * of items (skills, languages) or a paragraph. Each can be renamed, moved or
 * deleted; new ones come from common presets or start empty.
 */
import { cn } from "@carnet/core/cn";
import { move } from "@carnet/core/cv";
import {
  type EntriesSection,
  type Entry,
  newId,
  type Period,
  type Place,
  type Profile,
  type ProfileText,
  type Section,
  type SkillGroup,
  type SkillsSection,
} from "@carnet/core/profile";
import { tr } from "@carnet/core/text";
import { type ReactNode, useContext, useId } from "react";
import { Icon } from "~/components/icons";
import {
  MenuItem,
  MenuLabel,
  MenuSeparator,
  Popover,
  undoToast,
} from "~/components/overlays";
import { type HandleProps, SortableList } from "~/components/sortable";
import { Button, IconButton } from "~/components/ui";
import { type Pair, pick, t, uiLang } from "~/i18n";
import {
  BulletsField,
  ItemsField,
  lacking,
  PeriodFields,
  TagsField,
  TextField,
  UrlField,
  type Writing,
  WritingContext,
} from "./fields";

/** Change the profile: `change` receives a copy to change in place. */
export type Update = (change: (profile: Profile) => void) => void;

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
  tr(text, writing === "both" ? uiLang() : writing);

const entryTexts = (e: Entry) => [
  e.title,
  e.subtitle,
  e.note,
  e.summary,
  e.location?.city,
  e.location?.country,
  ...(e.highlights ?? []).map((h) => h.text),
];
const groupTexts = (g: SkillGroup) => [g.name, ...g.items];
const untranslatedIn = (texts: (ProfileText | undefined)[]) =>
  texts.some((text) => lacking(text) !== null);

/** Where texts still lack a language: what to open, and where to look. */
export interface Untranslated {
  /** Its place in the page, to go from one to the next. */
  order: number;
  selector: string;
  /** The item to open. */
  open?: string;
  /** The section whose title to edit. */
  rename?: string;
}

/** The texts written in one language only, side by side: how many, and where. */
export function untranslated(profile: Profile) {
  const places: Untranslated[] = [];
  let count = 0;
  let order = 0;
  const check = (
    texts: (ProfileText | undefined)[],
    place: Omit<Untranslated, "order">,
  ) => {
    order++;
    const missing = texts.filter((text) => lacking(text) !== null).length;
    if (!missing) return;
    count += missing;
    places.push({ ...place, order });
  };
  check([profile.headline, profile.summary], { selector: "#identity" });
  check([profile.contact.location?.city, profile.contact.location?.country], {
    selector: "#contact",
  });
  for (const s of profile.sections) {
    check([s.title], { selector: `[data-rename="${s.id}"]`, rename: s.id });
    if (s.kind === "text") check([s.text], { selector: `#s-${s.id}` });
    const items =
      s.kind === "entries"
        ? s.entries.map((e) => [e.id, entryTexts(e)] as const)
        : s.kind === "skills"
          ? s.groups.map((g) => [g.id, groupTexts(g)] as const)
          : [];
    for (const [id, texts] of items)
      check(texts, {
        selector: `[data-item="${s.id}:${id}"]`,
        open: `${s.id}:${id}`,
      });
  }
  return { places, count };
}

interface Preset {
  id: string;
  kind: Section["kind"];
  name: Pair;
  add?: Pair;
  /** What an entry's title and subtitle are, in this kind of section. */
  labels?: { title: Pair; subtitle: Pair; note?: Pair };
  repository?: boolean;
  /** Skill groups: what the group's name and items are. */
  group?: { name: Pair; items: Pair };
}

const presets: Preset[] = [
  {
    id: "experience",
    kind: "entries",
    name: { fr: "Expérience professionnelle", en: "Work Experience" },
    add: { fr: "Ajouter une expérience", en: "Add an experience" },
    labels: {
      title: { fr: "Poste", en: "Job title" },
      subtitle: { fr: "Employeur", en: "Employer" },
    },
  },
  {
    id: "education",
    kind: "entries",
    name: { fr: "Formation", en: "Education" },
    add: { fr: "Ajouter une formation", en: "Add a course" },
    labels: {
      title: { fr: "Diplôme ou formation", en: "Degree or course" },
      subtitle: { fr: "École ou organisme", en: "School or provider" },
    },
  },
  {
    id: "projects",
    kind: "entries",
    name: { fr: "Projets", en: "Projects" },
    add: { fr: "Ajouter un projet", en: "Add a project" },
    labels: {
      title: { fr: "Nom du projet", en: "Project name" },
      subtitle: {
        fr: "Cadre (entreprise, cours…)",
        en: "Setting (company, course…)",
      },
      note: { fr: "Contexte", en: "Context" },
    },
    repository: true,
  },
  {
    id: "volunteering",
    kind: "entries",
    name: { fr: "Bénévolat", en: "Volunteering" },
    add: { fr: "Ajouter un engagement", en: "Add a role" },
    labels: {
      title: { fr: "Rôle", en: "Role" },
      subtitle: { fr: "Association", en: "Organisation" },
    },
  },
  {
    id: "certifications",
    kind: "entries",
    name: { fr: "Certifications", en: "Certifications" },
    add: { fr: "Ajouter une certification", en: "Add a certification" },
    labels: {
      title: { fr: "Certification", en: "Certification" },
      subtitle: { fr: "Délivrée par", en: "Issued by" },
    },
  },
  {
    id: "skills",
    kind: "skills",
    name: { fr: "Compétences", en: "Skills" },
    group: {
      name: { fr: "Nom du groupe", en: "Group name" },
      items: { fr: "Éléments", en: "Items" },
    },
  },
  {
    id: "languages",
    kind: "skills",
    name: { fr: "Langues", en: "Languages" },
    add: { fr: "Ajouter une langue", en: "Add a language" },
    group: {
      name: { fr: "Langue", en: "Language" },
      items: { fr: "Niveau, certificat…", en: "Level, certificate…" },
    },
  },
  {
    id: "interests",
    kind: "text",
    name: { fr: "Centres d'intérêt", en: "Interests" },
  },
];

const presetOf = (section: Section) =>
  presets.find(
    (p) =>
      p.kind === section.kind &&
      (section.id === p.id || section.id.startsWith(`${p.id}-`)),
  );

const genericLabels: NonNullable<Preset["labels"]> = {
  title: { fr: "Intitulé", en: "Title" },
  subtitle: { fr: "Organisation", en: "Organisation" },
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
          title={t("Glisser pour réordonner", "Drag to reorder")}
          className="cursor-grab touch-none rounded-xs p-1 text-ink-3 opacity-50 group-hover/row:opacity-100 focus-visible:opacity-100"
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
                  {t("Sans titre", "Untitled")}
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
              {t("À traduire", "To translate")}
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
        label={t("Monter", "Move up")}
        disabled={index === 0}
        onClick={() => onMove(index - 1)}
      />
      <IconButton
        icon="moveDown"
        size="sm"
        label={t("Descendre", "Move down")}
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
        {t("Supprimer", "Delete")}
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
  return `${month(period.start)} – ${period.end === "present" ? t("aujourd'hui", "present") : month(period.end)}`;
}

function Nothing({ children }: { children: ReactNode }) {
  return (
    <p className="rounded-lg border border-dashed border-line px-4 py-5 text-center text-sm text-ink-3">
      {children}
    </p>
  );
}

/** What the sections share: where they are and what is open. */
export interface SectionState {
  update: Update;
  open: string | null;
  setOpen: (key: string | null) => void;
  /** The item just added, to focus. */
  fresh: string | null;
  setFresh: (key: string | null) => void;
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
  preset: Preset | undefined;
  change: (recipe: (entry: Entry) => void) => void;
  autoFocus: boolean;
}) {
  const labels = preset?.labels ?? genericLabels;
  return (
    <>
      <TextField
        label={pick(labels.title)}
        value={entry.title}
        autoFocus={autoFocus}
        onChange={(title) =>
          change((e) => {
            e.title = title ?? "";
          })
        }
      />
      <TextField
        label={pick(labels.note ?? { fr: "Précision", en: "Detail" })}
        hint={t(
          "en italique après l'intitulé, par ex. « Stage »",
          'in italics after the title, e.g. "Internship"',
        )}
        value={entry.note}
        onChange={(note) => change((e) => assign(e, "note", note))}
      />
      <TextField
        label={pick(labels.subtitle)}
        value={entry.subtitle}
        onChange={(subtitle) => change((e) => assign(e, "subtitle", subtitle))}
      />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <UrlField
          label={t("Lien", "Link")}
          hint={t("sur le nom de l'organisation", "on the organisation's name")}
          value={entry.url}
          onChange={(url) => change((e) => assign(e, "url", url))}
        />
        {(preset?.repository || entry.repository) && (
          <UrlField
            label={t("Code source", "Source code")}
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
          label={t("Ville", "City")}
          maxLength={80}
          value={entry.location?.city}
          onChange={(city) =>
            change((e) =>
              assign(e, "location", placeOf(city, e.location?.country)),
            )
          }
        />
        <TextField
          label={t("Pays", "Country")}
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
        label={t("Description", "Description")}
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
        label={t("Outils et technologies", "Tools and technologies")}
        hint={t("en italique sous l'intitulé", "in italics under the title")}
        value={entry.tags}
        onChange={(tags) => change((e) => assign(e, "tags", tags))}
      />
    </>
  );
}

function EntriesBody({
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
  const { update, open, setOpen, fresh, setFresh } = state;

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
    undoToast(
      t("Élément supprimé du profil", "Item deleted from the profile"),
      () =>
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
        <Nothing>
          {t(
            "Rien pour l'instant. Ajoutez le plus récent en premier.",
            "Nothing yet. Add the most recent first.",
          )}
        </Nothing>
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
                  writing === "both" && untranslatedIn(entryTexts(entry))
                }
                open={open === key}
                onToggle={() => {
                  setFresh(null);
                  setOpen(open === key ? null : key);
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

function SkillsBody({
  section,
  state,
}: {
  section: SkillsSection;
  state: SectionState;
}) {
  const writing = useContext(WritingContext);
  const shown = shownIn(writing);
  const labels = presetOf(section)?.group ?? {
    name: { fr: "Nom du groupe", en: "Group name" },
    items: { fr: "Éléments", en: "Items" },
  };
  const sid = section.id;
  const groups = section.groups;
  const { update, open, setOpen, fresh, setFresh } = state;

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
    undoToast(
      t("Groupe supprimé du profil", "Group deleted from the profile"),
      () =>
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
        <Nothing>
          {t(
            "Rien pour l'instant. Sur le CV, chaque groupe fait une ligne : « Outils : Canva, Excel ».",
            'Nothing yet. On the CV, each group is one line: "Tools: Canva, Excel".',
          )}
        </Nothing>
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
                  writing === "both" && untranslatedIn(groupTexts(group))
                }
                open={open === key}
                onToggle={() => {
                  setFresh(null);
                  setOpen(open === key ? null : key);
                }}
              >
                <TextField
                  label={pick(labels.name)}
                  value={group.name}
                  autoFocus={fresh === key}
                  onChange={(name) =>
                    change(group.id, (g) => {
                      g.name = name ?? "";
                    })
                  }
                />
                <ItemsField
                  label={pick(labels.items)}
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

export function SectionBlock({
  section,
  index,
  count,
  state,
  renaming,
  setRenaming,
}: {
  section: Section;
  index: number;
  count: number;
  state: SectionState;
  renaming: boolean;
  setRenaming: (on: boolean) => void;
}) {
  const writing = useContext(WritingContext);
  const shown = shownIn(writing);
  const { update, setOpen, setFresh } = state;
  const sid = section.id;
  const preset = presetOf(section);
  const title = shown(section.title);

  const moveTo = (to: number) =>
    update((p) => {
      p.sections = move(p.sections, index, to);
    });
  const remove = () => {
    update((p) => {
      p.sections = p.sections.filter((s) => s.id !== sid);
    });
    undoToast(
      t(`Section « ${title} » supprimée`, `Section "${title}" deleted`),
      () =>
        update((p) => {
          if (!p.sections.some((s) => s.id === sid))
            p.sections.splice(index, 0, section);
        }),
    );
  };
  const addItem = () => {
    if (section.kind === "text") return;
    const taken =
      section.kind === "entries"
        ? section.entries.map((e) => e.id)
        : section.groups.map((g) => g.id);
    const id = newId(taken);
    update((p) => {
      const s = p.sections.find((x) => x.id === sid);
      if (s?.kind === "entries") s.entries.unshift({ id, title: "" });
      if (s?.kind === "skills") s.groups.push({ id, name: "", items: [] });
    });
    setFresh(`${sid}:${id}`);
    setOpen(`${sid}:${id}`);
  };
  const full =
    section.kind === "entries"
      ? section.entries.length >= 60
      : section.kind === "skills" && section.groups.length >= 30;

  return (
    <section
      id={`s-${sid}`}
      tabIndex={-1}
      aria-labelledby={`h-${sid}`}
      className="scroll-mt-24 outline-none"
    >
      <div className="mb-3 flex items-end justify-between gap-3">
        <div className="min-w-0">
          <h2 id={`h-${sid}`} className="truncate text-lg font-semibold">
            {title || t("Section sans titre", "Untitled section")}
          </h2>
          <p className="text-sm text-ink-3">
            {section.kind === "entries"
              ? t("Une liste d'éléments datés.", "A list of dated items.")
              : section.kind === "skills"
                ? t(
                    "Des groupes d'éléments, une ligne chacun.",
                    "Groups of items, one line each.",
                  )
                : t("Un paragraphe.", "A paragraph.")}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          {section.kind !== "text" && (
            <Button size="sm" icon="plus" disabled={full} onClick={addItem}>
              {preset?.add
                ? pick(preset.add)
                : section.kind === "skills"
                  ? t("Ajouter un groupe", "Add a group")
                  : t("Ajouter", "Add")}
            </Button>
          )}
          <Popover
            align="end"
            button={(props) => (
              <IconButton
                icon="more"
                label={t(`Actions : ${title}`, `Actions: ${title}`)}
                {...props}
              />
            )}
          >
            {(close) => (
              <>
                <MenuItem
                  icon="pen"
                  onSelect={() => {
                    close();
                    setRenaming(true);
                  }}
                >
                  {t("Renommer", "Rename")}
                </MenuItem>
                <MenuItem
                  icon="moveUp"
                  disabled={index === 0}
                  onSelect={() => {
                    close();
                    moveTo(index - 1);
                  }}
                >
                  {t("Monter", "Move up")}
                </MenuItem>
                <MenuItem
                  icon="moveDown"
                  disabled={index === count - 1}
                  onSelect={() => {
                    close();
                    moveTo(index + 1);
                  }}
                >
                  {t("Descendre", "Move down")}
                </MenuItem>
                <MenuSeparator />
                <MenuItem
                  icon="trash"
                  danger
                  onSelect={() => {
                    close();
                    remove();
                  }}
                >
                  {t("Supprimer la section", "Delete the section")}
                </MenuItem>
              </>
            )}
          </Popover>
        </div>
      </div>

      {renaming && (
        <div
          data-rename={sid}
          className="mb-3 flex flex-col gap-3 rounded-lg border border-line bg-surface p-4 shadow-sm"
        >
          <TextField
            label={t("Titre de la section", "Section title")}
            hint={t(
              "tel qu'il s'affiche sur vos CV",
              "as it shows on your CVs",
            )}
            maxLength={120}
            autoFocus
            value={section.title}
            onChange={(value) =>
              update((p) => {
                const s = p.sections.find((x) => x.id === sid);
                if (s) s.title = value ?? "";
              })
            }
          />
          <Button
            size="sm"
            variant="primary"
            className="self-start"
            onClick={() => setRenaming(false)}
          >
            {t("Terminé", "Done")}
          </Button>
        </div>
      )}

      {section.kind === "entries" && (
        <EntriesBody section={section} state={state} />
      )}
      {section.kind === "skills" && (
        <SkillsBody section={section} state={state} />
      )}
      {section.kind === "text" && (
        <div className="rounded-lg border border-line bg-surface p-4 shadow-sm">
          <TextField
            label={t("Texte", "Text")}
            hideLabel
            multiline
            value={section.text}
            onChange={(value) =>
              update((p) => {
                const s = p.sections.find((x) => x.id === sid);
                if (s?.kind === "text") s.text = value ?? "";
              })
            }
          />
        </div>
      )}
    </section>
  );
}

export function AddSection({
  profile,
  update,
  onAdded,
}: {
  profile: Profile;
  update: Update;
  /** The new section's id; `rename` for one without a usual name. */
  onAdded: (id: string, rename: boolean) => void;
}) {
  const taken = profile.sections.map((s) => s.id);
  const available = presets.filter(
    (p) => !profile.sections.some((s) => presetOf(s) === p),
  );
  const add = (kind: Section["kind"], title: ProfileText, base?: string) => {
    const id = base && !taken.includes(base) ? base : newId(taken);
    const section: Section =
      kind === "entries"
        ? { id, kind, title, entries: [] }
        : kind === "skills"
          ? { id, kind, title, groups: [] }
          : { id, kind, title, text: "" };
    update((p) => {
      p.sections.push(section);
    });
    onAdded(id, !base);
  };
  const custom = { fr: "Nouvelle section", en: "New section" };
  return (
    <Popover
      button={(props) => (
        <Button icon="plus" disabled={profile.sections.length >= 20} {...props}>
          {t("Ajouter une section", "Add a section")}
        </Button>
      )}
    >
      {(close) => (
        <>
          {available.length > 0 && (
            <MenuLabel>{t("Sections courantes", "Common sections")}</MenuLabel>
          )}
          {available.map((p) => (
            <MenuItem
              key={p.id}
              onSelect={() => {
                close();
                add(p.kind, { ...p.name }, p.id);
              }}
            >
              {pick(p.name)}
            </MenuItem>
          ))}
          {available.length > 0 && <MenuSeparator />}
          <MenuItem
            hint={t(
              "Des éléments datés, avec lieu et points",
              "Dated items, with place and points",
            )}
            onSelect={() => {
              close();
              add("entries", custom);
            }}
          >
            {t("Liste libre", "Custom list")}
          </MenuItem>
          <MenuItem
            hint={t(
              "Des lignes « nom : éléments »",
              'Lines like "name: items"',
            )}
            onSelect={() => {
              close();
              add("skills", custom);
            }}
          >
            {t("Groupes d'éléments", "Groups of items")}
          </MenuItem>
          <MenuItem
            hint={t("Un paragraphe", "A paragraph")}
            onSelect={() => {
              close();
              add("text", custom);
            }}
          >
            {t("Texte libre", "Free text")}
          </MenuItem>
        </>
      )}
    </Popover>
  );
}
