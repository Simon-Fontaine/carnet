/**
 * The controls above each block of the page (a CV section, an entry, a skill
 * group, a letter's paragraph): shown on hover or focus, never printed.
 */
import { cn } from "@carnet/core/cn";
import {
  bulletKey,
  cvEdit,
  includedEntries,
  move,
  normalizeSections,
} from "@carnet/core/cv";
import type { PageEditing } from "@carnet/core/paper";
import type { MouseEvent } from "react";
import { focusField } from "~/components/editable";
import { Icon, type IconName } from "~/components/icons";
import { undoToast } from "~/components/overlays";
import { t } from "~/i18n";
import { newId } from "~/lib/store";
import type { CvDoc, Doc, Lang, LetterDoc, Profile } from "~/lib/types";

const pill =
  "flex items-center gap-0.5 rounded-md border border-line bg-surface/95 p-0.5 font-sans text-xs leading-none font-medium tracking-normal normal-case not-italic text-ink-2 shadow-sm backdrop-blur-xs";
const pillBtn =
  "flex h-5 items-center gap-1 rounded-xs px-1.5 text-xs text-ink-2 transition-colors hover:bg-hover hover:text-ink disabled:opacity-30 disabled:hover:bg-transparent";
const pillIconBtn =
  "flex size-5 items-center justify-center rounded-xs text-ink-2 transition-colors hover:bg-hover hover:text-ink disabled:opacity-30 disabled:hover:bg-transparent";

/** Where each bar sits above its block, and the hover or focus that shows it. */
const places = {
  section: {
    at: "-top-[4pt]",
    reveal:
      "group-focus-within/section:pointer-events-auto group-focus-within/section:opacity-100 group-hover/section:pointer-events-auto group-hover/section:opacity-100",
  },
  entry: {
    at: "-top-[21pt] pb-[4pt]",
    reveal:
      "group-focus-within/entry:pointer-events-auto group-focus-within/entry:opacity-100 group-hover/entry:pointer-events-auto group-hover/entry:opacity-100",
  },
  skill: {
    at: "-top-[20pt] pb-[3pt]",
    reveal:
      "group-focus-within/skill:pointer-events-auto group-focus-within/skill:opacity-100 group-hover/skill:pointer-events-auto group-hover/skill:opacity-100",
  },
  paragraph: {
    at: "-top-[20pt] pb-[4pt]",
    reveal:
      "group-focus-within/para:pointer-events-auto group-focus-within/para:opacity-100 group-hover/para:pointer-events-auto group-hover/para:opacity-100",
  },
};

interface Action {
  icon: IconName;
  /** The tooltip, and the name of a button that shows only its icon. */
  title: string;
  /** Beside the icon. */
  text?: string;
  disabled?: boolean;
  /** Its popover is open. */
  pressed?: boolean;
  onClick: (event: MouseEvent<HTMLButtonElement>) => void;
}

function BlockBar({
  place,
  pinned,
  actions,
}: {
  place: keyof typeof places;
  /** Shown without hover, while something it opened is open. */
  pinned?: boolean;
  actions: Action[];
}) {
  const { at, reveal } = places[place];
  return (
    <div
      data-editor-ui=""
      className={cn(
        "absolute right-0 z-20 transition-opacity duration-150 print:hidden",
        at,
        pinned
          ? "pointer-events-auto opacity-100"
          : cn("pointer-events-none opacity-0", reveal),
      )}
    >
      <div className={pill}>
        {actions.map((action) => (
          <button
            key={action.icon}
            type="button"
            className={cn(
              action.text ? pillBtn : pillIconBtn,
              action.pressed && "bg-accent-soft text-accent",
            )}
            disabled={action.disabled}
            title={action.title}
            aria-label={action.text ? undefined : action.title}
            onClick={action.onClick}
          >
            <Icon name={action.icon} size="xs" />
            {action.text}
          </button>
        ))}
      </div>
    </div>
  );
}

/** Up and down by one place, as far as the list goes. */
function moves(
  index: number,
  count: number,
  titles: { up: string; down: string },
  step: (delta: -1 | 1) => void,
): Action[] {
  return [
    {
      icon: "moveUp",
      title: titles.up,
      disabled: index <= 0,
      onClick: () => step(-1),
    },
    {
      icon: "moveDown",
      title: titles.down,
      disabled: index < 0 || index >= count - 1,
      onClick: () => step(1),
    },
  ];
}

/** Move a visible section past the previous/next visible section in one click. */
function moveVisibleSection(
  doc: CvDoc,
  profile: Profile,
  sid: string,
  delta: -1 | 1,
): CvDoc {
  const all = normalizeSections(doc.sections, profile);
  const visible = all.map((s, i) => ({ s, i })).filter(({ s }) => s.on);
  const pos = visible.findIndex(({ s }) => s.id === sid);
  const target = visible[pos + delta];
  if (pos < 0 || !target) return doc;
  return cvEdit.moveSection(doc, profile, visible[pos].i, target.i);
}

type Details = { sectionId: string; entryId: string; anchor: HTMLElement };

export function blockBars({
  doc,
  profile,
  lang,
  updateCv,
  updateLetter,
  details,
  setDetails,
  onAdd,
  onReuse,
}: {
  doc: Doc;
  profile: Profile;
  lang: Lang;
  updateCv: (change: (d: CvDoc) => CvDoc) => void;
  updateLetter: (change: (d: LetterDoc) => LetterDoc) => void;
  /** The entry whose details are open. */
  details: Details | null;
  setDetails: (details: Details | null) => void;
  /** Opens the add dialog on this section. */
  onAdd: (sectionId: string) => void;
  /** Opens the paragraphs of other letters, to reuse one here. */
  onReuse: (paragraphId: string) => void;
}): Pick<
  PageEditing,
  | "renderSectionBar"
  | "renderEntryBar"
  | "renderSkillBar"
  | "renderParagraphBar"
> {
  const included = (sid: string) => {
    if (doc.kind !== "cv") return [];
    const section = normalizeSections(doc.sections, profile).find(
      (s) => s.id === sid,
    );
    return section ? includedEntries(section, profile) : [];
  };

  return {
    renderSectionBar: (sid, kind) => {
      if (doc.kind !== "cv") return null;
      const visible = normalizeSections(doc.sections, profile).filter(
        (s) => s.on,
      );
      const index = visible.findIndex((s) => s.id === sid);
      const add: Action[] =
        kind === "entries" || kind === "skills"
          ? [
              {
                icon: "plus",
                title: t("Ajouter un élément", "Add entry"),
                text: t("Ajouter", "Add"),
                onClick: () => onAdd(sid),
              },
            ]
          : [];
      return (
        <BlockBar
          place="section"
          actions={[
            ...moves(
              index,
              visible.length,
              {
                up: t("Monter la section", "Move section up"),
                down: t("Descendre la section", "Move section down"),
              },
              (delta) =>
                updateCv((d) => moveVisibleSection(d, profile, sid, delta)),
            ),
            ...add,
            {
              icon: "eyeOff",
              title: t(
                "Masquer la section sur ce CV",
                "Hide section on this CV",
              ),
              onClick: () => {
                if (details?.sectionId === sid) setDetails(null);
                updateCv((d) => cvEdit.setSection(d, profile, sid, false));
                undoToast(
                  t(
                    "Section masquée sur ce CV (toujours dans votre profil)",
                    "Section hidden on this CV (still in your profile)",
                  ),
                  () =>
                    updateCv((d) => cvEdit.setSection(d, profile, sid, true)),
                );
              },
            },
          ]}
        />
      );
    },

    renderEntryBar: (sid, entryId) => {
      if (doc.kind !== "cv") return null;
      const entries = included(sid);
      const index = entries.findIndex((e) => e.id === entryId);
      const open = details?.sectionId === sid && details?.entryId === entryId;
      return (
        <BlockBar
          place="entry"
          pinned={open}
          actions={[
            ...moves(
              index,
              entries.length,
              {
                up: t("Monter l'élément", "Move entry up"),
                down: t("Descendre l'élément", "Move entry down"),
              },
              (delta) =>
                updateCv((d) =>
                  cvEdit.moveEntry(d, profile, sid, index, index + delta),
                ),
            ),
            {
              icon: "plus",
              title: t("Ajouter un point", "Add bullet"),
              text: t("Point", "Bullet"),
              onClick: () => {
                const id = `x-${newId()}`;
                updateCv((d) =>
                  cvEdit.addBullet(d, profile, sid, entryId, lang, id),
                );
                focusField(bulletKey(sid, entryId, id));
              },
            },
            {
              icon: "sliders",
              title: t(
                "Dates, lieu, outils et lignes affichées",
                "Dates, place, tools and visible lines",
              ),
              text: t("Détails", "Details"),
              pressed: open,
              onClick: (event) =>
                setDetails(
                  open
                    ? null
                    : { sectionId: sid, entryId, anchor: event.currentTarget },
                ),
            },
            {
              icon: "eyeOff",
              title: t("Masquer l'élément sur ce CV", "Hide entry on this CV"),
              onClick: () => {
                if (open) setDetails(null);
                updateCv((d) =>
                  cvEdit.setEntry(d, profile, sid, entryId, false),
                );
                undoToast(
                  t(
                    "Élément masqué sur ce CV (toujours dans votre profil)",
                    "Entry hidden on this CV (still in your profile)",
                  ),
                  () =>
                    updateCv((d) =>
                      cvEdit.setEntry(d, profile, sid, entryId, true),
                    ),
                );
              },
            },
          ]}
        />
      );
    },

    renderSkillBar: (sid, groupId) => {
      if (doc.kind !== "cv") return null;
      const groups = included(sid);
      const index = groups.findIndex((g) => g.id === groupId);
      return (
        <BlockBar
          place="skill"
          actions={[
            ...moves(
              index,
              groups.length,
              {
                up: t("Monter le groupe", "Move group up"),
                down: t("Descendre le groupe", "Move group down"),
              },
              (delta) =>
                updateCv((d) =>
                  cvEdit.moveEntry(d, profile, sid, index, index + delta),
                ),
            ),
            {
              icon: "eyeOff",
              title: t("Masquer le groupe sur ce CV", "Hide group on this CV"),
              onClick: () => {
                updateCv((d) =>
                  cvEdit.setEntry(d, profile, sid, groupId, false),
                );
                undoToast(
                  t("Groupe masqué sur ce CV", "Group hidden on this CV"),
                  () =>
                    updateCv((d) =>
                      cvEdit.setEntry(d, profile, sid, groupId, true),
                    ),
                );
              },
            },
          ]}
        />
      );
    },

    renderParagraphBar: (paragraphId) => {
      if (doc.kind !== "letter") return null;
      const index = doc.paragraphs.findIndex((p) => p.id === paragraphId);
      const removable =
        doc.paragraphs.length > 1 || Boolean(doc.paragraphs[0]?.text.trim());
      return (
        <BlockBar
          place="paragraph"
          actions={[
            ...moves(
              index,
              doc.paragraphs.length,
              {
                up: t("Monter le paragraphe", "Move paragraph up"),
                down: t("Descendre le paragraphe", "Move paragraph down"),
              },
              (delta) =>
                updateLetter((d) => ({
                  ...d,
                  paragraphs: move(d.paragraphs, index, index + delta),
                })),
            ),
            {
              icon: "plus",
              title: t("Insérer un paragraphe après", "Insert paragraph below"),
              text: t("Paragraphe", "Paragraph"),
              onClick: () => {
                const id = newId();
                updateLetter((d) => {
                  const list = [...d.paragraphs];
                  list.splice(index + 1, 0, { id, text: "" });
                  return { ...d, paragraphs: list };
                });
                focusField(`p:${id}`, 0);
              },
            },
            {
              icon: "copy",
              title: t(
                "Réutiliser un paragraphe d'une autre lettre",
                "Reuse a paragraph from another letter",
              ),
              text: t("Réutiliser", "Reuse"),
              onClick: () => onReuse(paragraphId),
            },
            {
              icon: "x",
              title: t("Retirer ce paragraphe", "Remove paragraph"),
              disabled: !removable,
              onClick: () =>
                updateLetter((d) => ({
                  ...d,
                  paragraphs:
                    d.paragraphs.length > 1
                      ? d.paragraphs.filter((p) => p.id !== paragraphId)
                      : [{ id: newId(), text: "" }],
                })),
            },
          ]}
        />
      );
    },
  };
}
