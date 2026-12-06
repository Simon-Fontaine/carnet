/**
 * Inline popover for a CV entry: toggle which lines appear on this CV
 * (dates, place, description, tools, hidden bullets) and edit dates, place,
 * tools and link directly in the master profile without leaving the editor.
 */
import { cn } from "@carnet/core/cn";
import {
  cvEdit,
  type EntryLine,
  includedBullets,
  includedEntries,
  normalizeSections,
} from "@carnet/core/cv";
import { type Entry, type Profile, profileLanguages } from "@carnet/core/profile";
import { tr } from "@carnet/core/text";
import { Icon } from "~/components/icons";
import { Floating, toast, undoToast } from "~/components/overlays";
import { Button, IconButton } from "~/components/ui";
import { t } from "~/i18n";
import { editProfile, saveProfile } from "~/lib/actions";
import { getStore } from "~/lib/store";
import type { CvDoc, Lang } from "~/lib/types";
import {
  PeriodFields,
  PlainField,
  TagsField,
  UrlField,
  writeText,
} from "~/pages/profile/fields";
import { assign, placeOf } from "~/pages/profile/sections";
import { Link } from "~/router";

const lineLabels: Record<EntryLine, () => string> = {
  period: () => t("Dates", "Dates"),
  place: () => t("Lieu", "Place"),
  summary: () => t("Description", "Description"),
  tags: () => t("Outils", "Tools"),
};

export function EntryDetailsPopover({
  anchor,
  sectionId,
  entryId,
  doc,
  profile,
  lang,
  updateCv,
  onClose,
}: {
  anchor: HTMLElement;
  sectionId: string;
  entryId: string;
  doc: CvDoc;
  profile: Profile;
  lang: Lang;
  updateCv: (change: (d: CvDoc) => CvDoc, coalesce?: string) => void;
  onClose: () => void;
}) {
  const section = profile.sections.find((s) => s.id === sectionId);
  const entry =
    section?.kind === "entries"
      ? section.entries.find((e) => e.id === entryId)
      : undefined;

  if (!entry) return null;

  const cvSection = normalizeSections(doc.sections, profile).find(
    (s) => s.id === sectionId,
  );
  const cvEntry = cvSection
    ? includedEntries(cvSection, profile).find((e) => e.id === entryId)
    : undefined;
  const hide = new Set<EntryLine>(cvEntry?.hide ?? []);
  const usedBullets = cvEntry
    ? includedBullets(doc, sectionId, cvEntry, profile)
    : [];
  const hiddenBullets = (entry.highlights ?? []).filter(
    (h) => !usedBullets.includes(h.id),
  );

  const lines: EntryLine[] = (
    ["period", "place", "summary", "tags"] as EntryLine[]
  ).filter((line) => {
    if (line === "period") return Boolean(entry.period);
    if (line === "place") return Boolean(entry.location);
    if (line === "summary") return Boolean(tr(entry.summary, lang));
    return Boolean(entry.tags?.length);
  });

  const patchEntry = (recipe: (e: Entry) => void) => {
    const before = structuredClone(getStore().profile);
    const res = editProfile((p) => {
      const s = p.sections.find((x) => x.id === sectionId);
      const target =
        s?.kind === "entries"
          ? s.entries.find((e) => e.id === entryId)
          : undefined;
      if (target) recipe(target);
    });
    if (!res.ok)
      toast(`${t("Pas enregistré :", "Not saved:")} ${res.issue}`, {
        tone: "error",
      });
    else
      undoToast(
        t("Profil mis à jour (tous vos brouillons)", "Profile updated (all drafts)"),
        () => saveProfile(before),
      );
  };

  return (
    <Floating
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      anchor={anchor}
      placement="bottom-end"
      gap={8}
      role="dialog"
      label={t("Détails de l'élément", "Entry details")}
      className="w-[min(26rem,calc(100vw-1.5rem))] flex-col overflow-hidden rounded-lg border border-line bg-surface shadow-lg open:flex"
    >
      {() => (
        <>
          <header className="flex items-center justify-between gap-2 border-b border-line px-4 py-2.5">
            <div className="min-w-0">
              <div className="truncate font-semibold">
                {tr(entry.title, lang) || t("Sans titre", "Untitled")}
              </div>
              <div className="text-xs text-ink-3">
                {t(
                  "Affichage sur ce CV et détails du profil",
                  "CV display & profile details",
                )}
              </div>
            </div>
            <IconButton
              icon="x"
              size="sm"
              label={t("Fermer", "Close")}
              onClick={onClose}
            />
          </header>

          <div className="scrollbar-thin flex flex-col gap-4 overflow-y-auto p-4">
            {lines.length > 0 && (
              <div>
                <div className="mb-1.5 text-xs font-medium text-ink-3 uppercase">
                  {t("Affiché sur ce CV", "Shown on this CV")}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {lines.map((line) => {
                    const off = hide.has(line);
                    return (
                      <button
                        key={line}
                        type="button"
                        aria-pressed={!off}
                        onClick={() =>
                          updateCv((d) =>
                            cvEdit.setLine(
                              d,
                              profile,
                              sectionId,
                              entryId,
                              line,
                              !off,
                            ),
                          )
                        }
                        className={cn(
                          "flex h-7 items-center gap-1 rounded-full border px-2.5 text-sm transition-colors",
                          off
                            ? "border-dashed border-line-strong text-ink-3 line-through hover:text-ink-2"
                            : "border-accent/40 bg-accent-soft/60 font-medium text-ink",
                        )}
                      >
                        {!off && (
                          <Icon
                            name="check"
                            size="xs"
                            className="text-accent"
                          />
                        )}
                        {lineLabels[line]()}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {hiddenBullets.length > 0 && (
              <div>
                <div className="mb-1.5 text-xs font-medium text-ink-3 uppercase">
                  {t("Points masqués du profil", "Hidden profile bullets")}
                </div>
                <div className="flex flex-col gap-1">
                  {hiddenBullets.map((h) => (
                    <button
                      key={h.id}
                      type="button"
                      onClick={() =>
                        updateCv((d) =>
                          cvEdit.setBullet(
                            d,
                            profile,
                            sectionId,
                            entryId,
                            h.id,
                            true,
                          ),
                        )
                      }
                      className="flex items-start gap-2 rounded-md border border-dashed border-line px-2.5 py-1.5 text-left text-sm text-ink-2 transition-colors hover:border-accent hover:bg-accent-soft/30 hover:text-ink"
                    >
                      <Icon
                        name="plus"
                        size="xs"
                        className="mt-1 shrink-0 text-accent"
                      />
                      <span className="line-clamp-2">{tr(h.text, lang)}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="flex flex-col gap-3 border-t border-line pt-3">
              <div>
                <div className="text-xs font-medium text-ink-3 uppercase">
                  {t("Modifier dans le profil", "Edit in profile")}
                </div>
                <p className="mt-0.5 text-xs text-ink-3">
                  {t(
                    "Ces champs mettent à jour votre profil et tous vos brouillons de CV.",
                    "These fields update your profile and all draft CVs.",
                  )}
                </p>
              </div>
              <PeriodFields
                value={entry.period}
                onChange={(period) =>
                  patchEntry((e) => assign(e, "period", period))
                }
              />
              <div className="grid grid-cols-2 gap-2.5">
                <PlainField
                  label={t("Ville", "City")}
                  maxLength={80}
                  value={tr(entry.location?.city, lang)}
                  onChange={(city) =>
                    patchEntry((e) =>
                      assign(
                        e,
                        "location",
                        placeOf(
                          writeText(
                            e.location?.city,
                            lang,
                            city,
                            profileLanguages(profile, lang),
                          ),
                          e.location?.country,
                        ),
                      ),
                    )
                  }
                />
                <PlainField
                  label={t("Pays", "Country")}
                  maxLength={80}
                  value={tr(entry.location?.country, lang)}
                  onChange={(country) =>
                    patchEntry((e) =>
                      assign(
                        e,
                        "location",
                        placeOf(
                          e.location?.city,
                          writeText(
                            e.location?.country,
                            lang,
                            country,
                            profileLanguages(profile, lang),
                          ),
                        ),
                      ),
                    )
                  }
                />
              </div>
              <TagsField
                label={t("Outils et technologies", "Tools and technologies")}
                value={entry.tags}
                onChange={(tags) => patchEntry((e) => assign(e, "tags", tags))}
              />
              <UrlField
                label={t("Lien", "Link")}
                value={entry.url}
                onChange={(url) => patchEntry((e) => assign(e, "url", url))}
              />
            </div>
          </div>

          <footer className="flex items-center justify-between gap-2 border-t border-line bg-sunken/60 px-4 py-2.5">
            <Link
              href={`/profile#s-${sectionId}`}
              className="text-xs font-medium text-accent underline-offset-2 hover:underline"
            >
              {t("Ouvrir dans Profil", "Open in Profile")}
            </Link>
            <Button size="sm" variant="primary" onClick={onClose}>
              OK
            </Button>
          </footer>
        </>
      )}
    </Floating>
  );
}
