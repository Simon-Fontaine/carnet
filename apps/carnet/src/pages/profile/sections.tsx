/**
 * The profile's sections: lists of entries (experience, education…), groups
 * of items (skills, languages) or a paragraph. Each can be renamed, moved or
 * deleted; new ones come from common presets or start empty.
 */
import { move } from "@carnet/core/cv";
import {
  newId,
  type Profile,
  type ProfileText,
  profileLanguages,
  type Section,
} from "@carnet/core/profile";
import type { Lang } from "@carnet/core/text";
import { useContext, useState } from "react";
import { Icon } from "~/components/icons";
import {
  ConfirmDialog,
  MenuItem,
  MenuLabel,
  MenuSeparator,
  Popover,
  undoToast,
} from "~/components/overlays";
import type { HandleProps } from "~/components/sortable";
import { Button, IconButton } from "~/components/ui";
import { t } from "~/i18n";
import { presetOf, presetTitle, sectionPresets } from "~/lib/section-presets";
import { missingLangs, TextField, WritingContext } from "./fields";
import {
  assign,
  EntriesBody,
  entryTexts,
  groupTexts,
  placeOf,
  type SectionState,
  SkillsBody,
  shownIn,
  type Update,
} from "./section-items";

export { assign, placeOf, type SectionState, shownIn, type Update };

/** Where texts still lack a language: what to open, which languages are missing, and where to look. */
export interface Untranslated {
  /** Its place in the page, to go from one to the next. */
  order: number;
  selector: string;
  /** Languages missing at this place, in profile language order. */
  missingLangs: Lang[];
  /** The item to open. */
  open?: string;
  /** The section whose title to edit. */
  rename?: string;
}

/** The texts missing a translation across `targets` (the profile's active languages). */
export function untranslated(profile: Profile, targets: readonly Lang[]) {
  const places: Untranslated[] = [];
  let count = 0;
  let order = 0;
  const check = (
    texts: (ProfileText | undefined)[],
    place: Omit<Untranslated, "order" | "missingLangs">,
  ) => {
    order++;
    const langsSet = new Set<Lang>();
    let missing = 0;
    for (const text of texts) {
      const m = missingLangs(text, targets);
      if (m.length > 0) {
        missing++;
        for (const l of m) langsSet.add(l);
      }
    }
    if (!missing) return;
    count += missing;
    places.push({
      ...place,
      order,
      missingLangs: targets.filter((l) => langsSet.has(l)),
    });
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

export function SectionBlock({
  section,
  index,
  count,
  handle,
  state,
  renaming,
  setRenaming,
}: {
  section: Section;
  index: number;
  count: number;
  handle?: HandleProps;
  state: SectionState;
  renaming: boolean;
  setRenaming: (on: boolean) => void;
}) {
  const writing = useContext(WritingContext);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const shown = shownIn(writing);
  const { update, openItem, setFresh } = state;
  const sid = section.id;
  const preset = presetOf(section);
  const title = shown(section.title);
  const hasContent =
    section.kind === "entries"
      ? section.entries.length > 0
      : section.kind === "skills"
        ? section.groups.length > 0
        : Boolean(
            typeof section.text === "string"
              ? section.text.trim()
              : Object.values(section.text).some((v) => v?.trim()),
          );

  const moveTo = (to: number) =>
    update((p) => {
      p.sections = move(p.sections, index, to);
    });
  const remove = () => {
    update((p) => {
      p.sections = p.sections.filter((s) => s.id !== sid);
    });
    undoToast(t("profile.sectionDeleted", { title }), () =>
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
    openItem(`${sid}:${id}`);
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
        <div className="flex min-w-0 items-start gap-1.5">
          {handle && count > 1 && (
            <span
              {...handle}
              title={t("profile.dragToReorder")}
              className="mt-0.5 flex size-6 shrink-0 cursor-grab touch-none items-center justify-center rounded-xs text-ink-3 opacity-50 transition-opacity hover:bg-hover hover:text-ink hover:opacity-100 focus-visible:opacity-100 active:cursor-grabbing"
            >
              <Icon name="grip" size="sm" />
            </span>
          )}
          <div className="min-w-0">
            <h2 id={`h-${sid}`} className="truncate text-md font-semibold">
              {title || t("profile.untitledSection")}
            </h2>
            <p className="text-sm text-ink-3">
              {section.kind === "entries"
                ? t("profile.aListOfDatedItems")
                : section.kind === "skills"
                  ? t("profile.groupsOfItemsOneLine")
                  : t("profile.aParagraph")}
            </p>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          {section.kind !== "text" && (
            <Button size="sm" icon="plus" disabled={full} onClick={addItem}>
              {preset?.add
                ? t(preset.add)
                : section.kind === "skills"
                  ? t("profile.addAGroup")
                  : t("common.add")}
            </Button>
          )}
          <Popover
            align="end"
            button={(props) => (
              <IconButton
                icon="more"
                label={t("profile.actions", { title })}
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
                  {t("common.rename")}
                </MenuItem>
                <MenuItem
                  icon="moveUp"
                  disabled={index === 0}
                  onSelect={() => {
                    close();
                    moveTo(index - 1);
                  }}
                >
                  {t("profile.moveUp")}
                </MenuItem>
                <MenuItem
                  icon="moveDown"
                  disabled={index === count - 1}
                  onSelect={() => {
                    close();
                    moveTo(index + 1);
                  }}
                >
                  {t("profile.moveDown")}
                </MenuItem>
                <MenuSeparator />
                <MenuItem
                  icon="trash"
                  danger
                  onSelect={() => {
                    close();
                    if (hasContent) setConfirmDelete(true);
                    else remove();
                  }}
                >
                  {t("profile.deleteTheSection")}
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
            label={t("profile.sectionTitle")}
            hint={t("profile.asItShowsOnYour")}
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
            {t("profile.done")}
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
            label={t("profile.text")}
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
      <ConfirmDialog
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        title={t("profile.deleteThisSection")}
        message={t("profile.deleteSectionConfirm", {
          title: title || t("profile.untitledSection"),
        })}
        confirmLabel={t("common.delete")}
        danger
        onConfirm={remove}
      />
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
  const available = sectionPresets.filter(
    (p) => !profile.sections.some((s) => presetOf(s)?.id === p.id),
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
  const custom: ProfileText = {
    fr: "Nouvelle section",
    en: "New section",
    nl: "Nieuwe sectie",
    de: "Neuer Abschnitt",
  };
  const activeLangs = profileLanguages(profile);
  return (
    <Popover
      button={(props) => (
        <Button icon="plus" disabled={profile.sections.length >= 20} {...props}>
          {t("profile.addASection")}
        </Button>
      )}
    >
      {(close) => (
        <>
          {available.length > 0 && (
            <MenuLabel>{t("profile.commonSections")}</MenuLabel>
          )}
          {available.map((p) => (
            <MenuItem
              key={p.id}
              onSelect={() => {
                close();
                add(p.kind, presetTitle(p, activeLangs), p.id);
              }}
            >
              {t(p.name)}
            </MenuItem>
          ))}
          {available.length > 0 && <MenuSeparator />}
          <MenuItem
            hint={t("profile.datedItemsWithPlaceAnd")}
            onSelect={() => {
              close();
              add("entries", custom);
            }}
          >
            {t("profile.customList")}
          </MenuItem>
          <MenuItem
            hint={t("profile.linesLikeNameItems")}
            onSelect={() => {
              close();
              add("skills", custom);
            }}
          >
            {t("profile.groupsOfItems")}
          </MenuItem>
          <MenuItem
            hint={t("profile.aParagraph2")}
            onSelect={() => {
              close();
              add("text", custom);
            }}
          >
            {t("profile.freeText")}
          </MenuItem>
        </>
      )}
    </Popover>
  );
}
