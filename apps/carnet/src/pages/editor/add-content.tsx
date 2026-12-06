/**
 * "+ Ajouter une section ou un élément": right under the CV sheet, lets the
 * person either bring back hidden items from their profile in one click, or
 * create a brand-new section / entry / skill group that updates BOTH the
 * master profile and the current CV at once (zero round-trip to /profile).
 */
import {
  availableIds,
  cvEdit,
  includedEntries,
  normalizeSections,
  SUMMARY,
} from "@carnet/core/cv";
import { docLabels } from "@carnet/core/labels";
import {
  type Entry,
  newId,
  type Period,
  type Profile,
  type Section,
} from "@carnet/core/profile";
import { tr } from "@carnet/core/text";
import { useState } from "react";
import { focusField } from "~/components/editable";
import { Icon } from "~/components/icons";
import { Dialog, toast, toastError } from "~/components/overlays";
import {
  Button,
  Choices,
  Field,
  Input,
  Segmented,
  Select,
} from "~/components/ui";
import { type Pair, pick, t } from "~/i18n";
import {
  addProfileEntry,
  addProfileSection,
  addProfileSkillGroup,
} from "~/lib/actions";
import type { CvDoc, Lang } from "~/lib/types";
import { PeriodFields } from "~/pages/profile/fields";

interface SectionPreset {
  id: string;
  kind: Section["kind"];
  name: Pair;
}

const sectionPresets: SectionPreset[] = [
  {
    id: "experience",
    kind: "entries",
    name: { fr: "Expérience professionnelle", en: "Work Experience" },
  },
  {
    id: "education",
    kind: "entries",
    name: { fr: "Formation", en: "Education" },
  },
  { id: "projects", kind: "entries", name: { fr: "Projets", en: "Projects" } },
  {
    id: "volunteering",
    kind: "entries",
    name: { fr: "Bénévolat", en: "Volunteering" },
  },
  {
    id: "certifications",
    kind: "entries",
    name: { fr: "Certifications", en: "Certifications" },
  },
  {
    id: "skills",
    kind: "skills",
    name: { fr: "Compétences", en: "Skills" },
  },
  {
    id: "languages",
    kind: "skills",
    name: { fr: "Langues", en: "Languages" },
  },
  {
    id: "interests",
    kind: "text",
    name: { fr: "Centres d'intérêt", en: "Interests" },
  },
];

export function AddContentDialog({
  open,
  onClose,
  initialSectionId,
  doc,
  profile,
  lang,
  updateCv,
}: {
  open: boolean;
  onClose: () => void;
  /** Pre-selected section when triggered from a section header's "+" button. */
  initialSectionId?: string | null;
  doc: CvDoc;
  profile: Profile;
  lang: Lang;
  updateCv: (change: (d: CvDoc) => CvDoc, coalesce?: string) => void;
}) {
  const normalized = normalizeSections(doc.sections, profile);

  // Hidden sections & entries currently available in the profile.
  const hiddenSections = normalized
    .filter((s) => !s.on)
    .map((s) => {
      if (s.id === SUMMARY)
        return { id: SUMMARY, label: docLabels[lang].summary };
      const p = profile.sections.find((x) => x.id === s.id);
      return p ? { id: p.id, label: tr(p.title, lang) || p.id } : null;
    })
    .filter((x): x is { id: string; label: string } => Boolean(x));

  const hiddenItems: {
    sectionId: string;
    sectionTitle: string;
    itemId: string;
    label: string;
  }[] = [];
  for (const cvSec of normalized) {
    if (!cvSec.on || cvSec.id === SUMMARY) continue;
    const sec = profile.sections.find((s) => s.id === cvSec.id);
    if (!sec || sec.kind === "text") continue;
    const used = new Set(includedEntries(cvSec, profile).map((e) => e.id));
    for (const id of availableIds(sec)) {
      if (used.has(id)) continue;
      const label =
        sec.kind === "entries"
          ? tr(sec.entries.find((e) => e.id === id)?.title, lang)
          : tr(sec.groups.find((g) => g.id === id)?.name, lang);
      hiddenItems.push({
        sectionId: sec.id,
        sectionTitle: tr(sec.title, lang),
        itemId: id,
        label: label || t("Sans titre", "Untitled"),
      });
    }
  }

  const itemSections = profile.sections.filter((s) => s.kind !== "text");
  const defaultSectionId =
    (initialSectionId &&
      itemSections.some((s) => s.id === initialSectionId) &&
      initialSectionId) ||
    itemSections[0]?.id ||
    "";

  const [mode, setMode] = useState<"entry" | "section">(
    initialSectionId || itemSections.length > 0 ? "entry" : "section",
  );
  const [sectionId, setSectionId] = useState(defaultSectionId);
  const targetSection = profile.sections.find((s) => s.id === sectionId);

  const [entryTitle, setEntryTitle] = useState("");
  const [subtitle, setSubtitle] = useState("");
  const [period, setPeriod] = useState<Period | undefined>(undefined);
  const [city, setCity] = useState("");
  const [firstBullet, setFirstBullet] = useState("");

  const [groupName, setGroupName] = useState("");
  const [groupItems, setGroupItems] = useState("");

  const [customTitle, setCustomTitle] = useState("");
  const [customKind, setCustomKind] = useState<Section["kind"]>("entries");

  const availablePresets = sectionPresets.filter(
    (p) => !profile.sections.some((s) => s.id === p.id),
  );

  const createEntry = () => {
    if (!targetSection) return;
    if (targetSection.kind === "entries") {
      if (!entryTitle.trim()) return;
      const id = newId(targetSection.entries.map((e) => e.id));
      const entry: Entry = {
        id,
        title: { [lang]: entryTitle.trim() },
        ...(subtitle.trim() ? { subtitle: { [lang]: subtitle.trim() } } : {}),
        ...(period ? { period } : {}),
        ...(city.trim() ? { location: { city: city.trim() } } : {}),
        ...(firstBullet.trim()
          ? {
              highlights: [
                { id: newId(), text: { [lang]: firstBullet.trim() } },
              ],
            }
          : {}),
      };
      const res = addProfileEntry(targetSection.id, entry);
      if (!res.ok) return toastError(new Error(res.issue));
      updateCv((d) => {
        const next = cvEdit.setEntry(
          d,
          res.profile,
          targetSection.id,
          id,
          true,
        );
        // Move the newly created entry to the top of its section on the CV.
        const sec = normalizeSections(next.sections, res.profile).find(
          (s) => s.id === targetSection.id,
        );
        const list = sec ? includedEntries(sec, res.profile) : [];
        const from = list.findIndex((e) => e.id === id);
        return from > 0
          ? cvEdit.moveEntry(next, res.profile, targetSection.id, from, 0)
          : next;
      });
      toast(
        t(
          "Ajouté à votre profil et à ce CV",
          "Added to your profile and this CV",
        ),
      );
      onClose();
      focusField(`${targetSection.id}:${id}:title`);
      return;
    }
    if (targetSection.kind === "skills") {
      if (!groupName.trim()) return;
      const id = newId(targetSection.groups.map((g) => g.id));
      const items = groupItems
        .split(/[,\n]/)
        .map((s) => s.trim())
        .filter(Boolean);
      const res = addProfileSkillGroup(targetSection.id, {
        id,
        name: { [lang]: groupName.trim() },
        items: items.length ? items : [groupName.trim()],
      });
      if (!res.ok) return toastError(new Error(res.issue));
      updateCv((d) =>
        cvEdit.setEntry(d, res.profile, targetSection.id, id, true),
      );
      toast(
        t(
          "Groupe ajouté à votre profil et à ce CV",
          "Group added to your profile and this CV",
        ),
      );
      onClose();
      focusField(`${targetSection.id}:${id}:items`);
    }
  };

  const createSection = (preset?: SectionPreset) => {
    const id = preset ? preset.id : newId(profile.sections.map((s) => s.id));
    const kind = preset ? preset.kind : customKind;
    const title = preset
      ? { fr: preset.name.fr, en: preset.name.en }
      : { [lang]: customTitle.trim() };
    if (!preset && !customTitle.trim()) return;
    const section: Section =
      kind === "entries"
        ? { id, kind: "entries", title, entries: [] }
        : kind === "skills"
          ? { id, kind: "skills", title, groups: [] }
          : { id, kind: "text", title, text: { [lang]: "" } };
    const res = addProfileSection(section);
    if (!res.ok) return toastError(new Error(res.issue));
    updateCv((d) => cvEdit.setSection(d, res.profile, id, true));
    toast(
      t(
        "Section ajoutée à votre profil et à ce CV",
        "Section added to your profile and this CV",
      ),
    );
    if (kind === "text") {
      onClose();
      focusField(`${id}:text`);
    } else {
      setSectionId(id);
      setMode("entry");
    }
  };

  const hasHidden =
    !initialSectionId && (hiddenSections.length > 0 || hiddenItems.length > 0);
  const canCreateEntry =
    targetSection?.kind === "entries"
      ? Boolean(entryTitle.trim())
      : targetSection?.kind === "skills"
        ? Boolean(groupName.trim())
        : false;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      width="md"
      title={
        initialSectionId && targetSection
          ? t(
              `Ajouter dans « ${tr(targetSection.title, lang)} »`,
              `Add to "${tr(targetSection.title, lang)}"`,
            )
          : t("Ajouter au CV", "Add to CV")
      }
      description={t(
        "Affichez un élément masqué de votre profil, ou créez-en un : il s'ajoute aussi au profil.",
        "Show a hidden item from your profile, or create one: it's added to the profile too.",
      )}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t("Fermer", "Close")}
          </Button>
          {mode === "entry" && targetSection && (
            <Button
              variant="primary"
              icon="plus"
              disabled={!canCreateEntry}
              onClick={createEntry}
            >
              {t("Ajouter au CV et au profil", "Add to CV and profile")}
            </Button>
          )}
          {mode === "section" && (
            <Button
              variant="primary"
              icon="plus"
              disabled={!customTitle.trim()}
              onClick={() => createSection()}
            >
              {t("Créer la section", "Create section")}
            </Button>
          )}
        </>
      }
    >
      <div className="flex flex-col gap-5">
        {hasHidden && (
          <div className="flex flex-col gap-2.5 rounded-lg border border-line bg-sunken/50 p-3.5">
            <div className="text-xs font-semibold text-ink-2 uppercase">
              {t("Masqués de votre profil", "Hidden from your profile")}
            </div>
            {hiddenSections.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {hiddenSections.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => {
                      updateCv((d) =>
                        cvEdit.setSection(d, profile, s.id, true),
                      );
                      toast(t(`« ${s.label} » affiché`, `"${s.label}" shown`));
                    }}
                    className="flex h-7 items-center gap-1.5 rounded-full border border-line bg-surface px-2.5 text-sm text-ink transition-colors hover:border-accent hover:bg-accent-soft/50"
                  >
                    <Icon name="plus" size="xs" className="text-accent" />
                    {s.label}
                  </button>
                ))}
              </div>
            )}
            {hiddenItems.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {hiddenItems.map((item) => (
                  <button
                    key={`${item.sectionId}:${item.itemId}`}
                    type="button"
                    onClick={() => {
                      updateCv((d) =>
                        cvEdit.setEntry(
                          d,
                          profile,
                          item.sectionId,
                          item.itemId,
                          true,
                        ),
                      );
                      toast(
                        t(`« ${item.label} » affiché`, `"${item.label}" shown`),
                      );
                    }}
                    className="flex h-7 items-center gap-1.5 rounded-full border border-line bg-surface px-2.5 text-sm text-ink-2 transition-colors hover:border-accent hover:bg-accent-soft/50 hover:text-ink"
                  >
                    <Icon name="plus" size="xs" className="text-accent" />
                    <span className="max-w-52 truncate">{item.label}</span>
                    <span className="text-xs text-ink-3">
                      · {item.sectionTitle}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {!initialSectionId && (
          <Segmented
            label={t("Que créer ?", "What to create?")}
            value={mode}
            onChange={setMode}
            className="self-start"
            options={[
              ...(itemSections.length > 0
                ? [
                    {
                      value: "entry" as const,
                      label: t("Nouvel élément", "New entry"),
                    },
                  ]
                : []),
              {
                value: "section" as const,
                label: t("Nouvelle section", "New section"),
              },
            ]}
          />
        )}

        {mode === "entry" && targetSection && (
          <form
            className="flex flex-col gap-3.5"
            onSubmit={(e) => {
              e.preventDefault();
              if (canCreateEntry) createEntry();
            }}
          >
            {!initialSectionId && itemSections.length > 1 && (
              <Field label={t("Dans la section", "In section")}>
                <Select
                  value={sectionId}
                  onChange={(e) => setSectionId(e.target.value)}
                >
                  {itemSections.map((s) => (
                    <option key={s.id} value={s.id}>
                      {tr(s.title, lang)}
                    </option>
                  ))}
                </Select>
              </Field>
            )}

            {targetSection.kind === "entries" ? (
              <>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <Field label={t("Intitulé", "Title")}>
                    <Input
                      autoFocus
                      value={entryTitle}
                      onChange={(e) => setEntryTitle(e.target.value)}
                      placeholder={t(
                        "Poste, diplôme ou projet…",
                        "Job title, degree or project…",
                      )}
                    />
                  </Field>
                  <Field
                    label={t("Organisation ou école", "Organisation or school")}
                    optional
                  >
                    <Input
                      value={subtitle}
                      onChange={(e) => setSubtitle(e.target.value)}
                    />
                  </Field>
                </div>
                <PeriodFields value={period} onChange={setPeriod} optional />
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <Field label={t("Ville", "City")} optional>
                    <Input
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                    />
                  </Field>
                  <Field label={t("Premier point", "First bullet")} optional>
                    <Input
                      value={firstBullet}
                      onChange={(e) => setFirstBullet(e.target.value)}
                    />
                  </Field>
                </div>
              </>
            ) : (
              <>
                <Field label={t("Nom du groupe", "Group name")}>
                  <Input
                    autoFocus
                    value={groupName}
                    onChange={(e) => setGroupName(e.target.value)}
                    placeholder={t(
                      "ex. Outils, Langues…",
                      "e.g. Tools, Languages…",
                    )}
                  />
                </Field>
                <Field
                  label={t("Éléments", "Items")}
                  hint={t("Séparés par des virgules", "Separated by commas")}
                >
                  <Input
                    value={groupItems}
                    onChange={(e) => setGroupItems(e.target.value)}
                    placeholder={t(
                      "ex. Excel, Notion, Figma",
                      "e.g. Excel, Notion, Figma",
                    )}
                  />
                </Field>
              </>
            )}
            <button type="submit" hidden />
          </form>
        )}

        {mode === "section" && (
          <div className="flex flex-col gap-4">
            {availablePresets.length > 0 && (
              <div>
                <div className="mb-2 text-xs font-medium text-ink-3 uppercase">
                  {t("Sections courantes", "Common sections")}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {availablePresets.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => createSection(preset)}
                      className="flex h-8 items-center gap-1.5 rounded-md border border-line bg-surface px-3 text-sm font-medium transition-colors hover:border-accent hover:bg-accent-soft/50"
                    >
                      <Icon name="plus" size="xs" className="text-accent" />
                      {pick(preset.name)}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <form
              className="flex flex-col gap-3 border-t border-line pt-3"
              onSubmit={(e) => {
                e.preventDefault();
                if (customTitle.trim()) createSection();
              }}
            >
              <div className="text-xs font-medium text-ink-3 uppercase">
                {t("Ou une section personnalisée", "Or a custom section")}
              </div>
              <Field label={t("Titre de la section", "Section title")}>
                <Input
                  value={customTitle}
                  onChange={(e) => setCustomTitle(e.target.value)}
                  placeholder={t(
                    "ex. Publications, Conférences…",
                    "e.g. Publications, Talks…",
                  )}
                />
              </Field>
              <Choices
                label={t("Forme de la section", "Kind of section")}
                value={customKind}
                onChange={setCustomKind}
                options={[
                  { value: "entries", label: t("Liste datée", "Dated list") },
                  {
                    value: "skills",
                    label: t("Groupes de compétences", "Skill groups"),
                  },
                  { value: "text", label: t("Paragraphe", "Paragraph") },
                ]}
              />
              <button type="submit" hidden />
            </form>
          </div>
        )}
      </div>
    </Dialog>
  );
}
