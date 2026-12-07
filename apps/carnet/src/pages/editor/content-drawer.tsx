/**
 * Left collapsible "Contenu" panel for CVs: compact document options (phone,
 * photo, the document's colour) and the full outline for bulk show/hide and
 * drag reordering.
 */
import type { Profile } from "@carnet/core/profile";
import { AccentPicker } from "~/components/accent-picker";
import { Checkbox, IconButton } from "~/components/ui";
import { t } from "~/i18n";
import { addAccent } from "~/lib/actions";
import type { CvDoc, Lang } from "~/lib/types";
import { CvOutline } from "./cv-outline";
import { PhoneOption } from "./phone-option";

export function ContentDrawer({
  doc,
  profile,
  hasPhoto,
  lang,
  favourites,
  updateCv,
  readOnly,
  selected,
  setHighlight,
  onAddContent,
  onClose,
}: {
  doc: CvDoc;
  profile: Profile;
  hasPhoto: boolean;
  lang: Lang;
  /** The favourite colours (Réglages). */
  favourites: string[];
  updateCv: (change: (d: CvDoc) => CvDoc, coalesce?: string) => void;
  readOnly: boolean;
  selected: string | null;
  setHighlight: (block: string | null) => void;
  onAddContent: () => void;
  onClose: () => void;
}) {
  return (
    <div className="flex h-full min-h-0 flex-col">
      <header className="flex shrink-0 items-center justify-between gap-2 border-b border-line px-4 py-3">
        <div>
          <h2 className="font-semibold">{t("editor.content")}</h2>
          <p className="text-xs text-ink-3">{t("editor.tickDragToReorder")}</p>
        </div>
        <div className="flex items-center gap-1">
          {!readOnly && (
            <IconButton
              icon="plus"
              size="sm"
              label={t("editor.addSectionOrEntry")}
              onClick={onAddContent}
            />
          )}
          <IconButton
            icon="x"
            size="sm"
            label={t("common.close")}
            onClick={onClose}
          />
        </div>
      </header>

      <div className="scrollbar-thin min-h-0 flex-1 overflow-y-auto">
        <div className="flex flex-col gap-3 border-b border-line px-4 py-3 text-sm">
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-ink-2">
            <PhoneOption
              hasPhone={Boolean(profile.contact.phone)}
              checked={doc.showPhone}
              disabled={readOnly}
              onChange={(showPhone) => updateCv((d) => ({ ...d, showPhone }))}
              label={t("common.phone")}
            />
            {hasPhoto && (
              <Checkbox
                checked={doc.showPhoto}
                disabled={readOnly}
                onChange={(showPhoto) => updateCv((d) => ({ ...d, showPhoto }))}
                label={t("editor.photo")}
              />
            )}
          </div>
          {!doc.sentAt && (
            <div className="flex flex-col gap-1.5">
              <span className="font-medium text-ink-2">
                {t("editor.colour")}
              </span>
              <AccentPicker
                compact
                label={t("editor.documentColour")}
                disabled={readOnly}
                value={doc.accent}
                favourites={favourites}
                onPick={(accent) =>
                  updateCv((d) => ({ ...d, accent }), "accent")
                }
                onAdd={addAccent}
              />
            </div>
          )}
        </div>

        <CvOutline
          doc={doc}
          profile={profile}
          lang={lang}
          update={updateCv}
          readOnly={readOnly}
          selected={selected}
          setHighlight={setHighlight}
        />
      </div>
    </div>
  );
}
