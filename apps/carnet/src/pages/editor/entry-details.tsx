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
import {
  type Entry,
  type Profile,
  profileLanguages,
} from "@carnet/core/profile";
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
import styles from "./popovers.module.css";

const lineLabels: Record<EntryLine, () => string> = {
  period: () => t("editor.dates"),
  place: () => t("common.place"),
  summary: () => t("common.description"),
  tags: () => t("common.tools"),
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
      toast(`${t("profile.notSaved")} ${res.issue}`, {
        tone: "error",
      });
    else
      undoToast(t("editor.profileUpdatedAllDrafts"), () => saveProfile(before));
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
      label={t("editor.entryDetails")}
      className={styles.entryPopover}
    >
      {() => (
        <>
          <header className={styles.entryHeader}>
            <div className={styles.entryHeaderText}>
              <div className={styles.entryTitle}>
                {tr(entry.title, lang) || t("common.untitled")}
              </div>
              <div className={styles.entrySub}>
                {t("editor.cvDisplayProfileDetails")}
              </div>
            </div>
            <IconButton
              icon="x"
              size="sm"
              label={t("common.close")}
              onClick={onClose}
            />
          </header>

          <div className={styles.entryBody}>
            {lines.length > 0 && (
              <div>
                <div className={cn(styles.eyebrow, styles.eyebrowMb)}>
                  {t("editor.shownOnThisCv")}
                </div>
                <div className={styles.chipGroup}>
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
                          styles.lineChip,
                          off && styles.lineChipOff,
                        )}
                      >
                        {!off && (
                          <Icon
                            name="check"
                            size="xs"
                            className={styles.accentIcon}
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
                <div className={cn(styles.eyebrow, styles.eyebrowMb)}>
                  {t("editor.hiddenProfileBullets")}
                </div>
                <div className={styles.bulletRestoreList}>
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
                      className={styles.bulletRestoreBtn}
                    >
                      <Icon
                        name="plus"
                        size="xs"
                        className={styles.bulletRestoreIcon}
                      />
                      <span className={styles.clamp2}>{tr(h.text, lang)}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className={styles.profileSection}>
              <div>
                <div className={styles.eyebrow}>
                  {t("editor.editInProfile")}
                </div>
                <p className={styles.profileHint}>
                  {t("editor.theseFieldsUpdateYourProfile")}
                </p>
              </div>
              <PeriodFields
                value={entry.period}
                onChange={(period) =>
                  patchEntry((e) => assign(e, "period", period))
                }
              />
              <div className={styles.twoColCompact}>
                <PlainField
                  label={t("common.city")}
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
                  label={t("profile.country")}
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
                label={t("profile.toolsAndTechnologies")}
                value={entry.tags}
                onChange={(tags) => patchEntry((e) => assign(e, "tags", tags))}
              />
              <UrlField
                label={t("profile.link")}
                value={entry.url}
                onChange={(url) => patchEntry((e) => assign(e, "url", url))}
              />
            </div>
          </div>

          <footer className={styles.entryFooter}>
            <Link
              href={`/profile#s-${sectionId}`}
              className={styles.profileLink}
            >
              {t("editor.openInProfile")}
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
