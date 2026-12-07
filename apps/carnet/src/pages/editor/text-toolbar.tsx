/**
 * The pill above the focused text of a CV: back to the profile's wording,
 * into the profile for the next CVs, or a point out of this CV.
 */
import { cn } from "@carnet/core/cn";
import {
  bulletKey,
  type CvView,
  cvEdit,
  type Field,
  fieldByKey,
  isLocal,
} from "@carnet/core/cv";
import type { RefObject } from "react";
import { Icon } from "~/components/icons";
import { toastError, undoToast } from "~/components/overlays";
import { t } from "~/i18n";
import { adoptBullet, adoptWordings, saveProfile } from "~/lib/actions";
import { getStore } from "~/lib/store";
import type { CvDoc, Doc, Lang, Profile } from "~/lib/types";

/** The text being edited on the page, and its block. */
export interface Focus {
  field: Field;
  block: string;
  el: HTMLElement;
}

/** Whether TextToolbar has actions to display for the currently focused CV field. */
export function hasTextToolbar(
  focus: Focus | null,
  view: CvView | null,
  doc: Doc,
): boolean {
  if (!focus || !view || doc.kind !== "cv") return false;
  const field = fieldByKey(view, focus.field.key) ?? focus.field;
  const bullet = /:b:(.+)$/.exec(field.key)?.[1];
  const local = Boolean(bullet && isLocal(bullet));
  const showReset = field.adapted && !local;
  const canAdopt =
    !doc.frozen && (field.adapted || (local && field.value.trim() !== ""));
  return Boolean(showReset || bullet || canAdopt);
}

const btn =
  "flex h-6 items-center gap-1 rounded-xs px-2 text-xs font-medium text-ink-2 transition-colors hover:bg-hover hover:text-ink";

export function TextToolbar({
  focus,
  container,
  view,
  doc,
  profile,
  lang,
  updateCv,
  onDone,
}: {
  focus: Focus;
  container: RefObject<HTMLDivElement | null>;
  view: CvView;
  doc: CvDoc;
  profile: Profile;
  lang: Lang;
  updateCv: (change: (d: CvDoc) => CvDoc) => void;
  /** The text was handled: the pill can go. */
  onDone: () => void;
}) {
  const scroller = container.current;
  if (!scroller) return null;
  const field = fieldByKey(view, focus.field.key) ?? focus.field;
  const bullet = /:b:(.+)$/.exec(field.key)?.[1];
  const local = Boolean(bullet && isLocal(bullet));
  const showReset = field.adapted && !local;
  const canAdopt =
    !doc.frozen && (field.adapted || (local && field.value.trim() !== ""));
  if (!showReset && !bullet && !canAdopt) return null;

  const box = scroller.getBoundingClientRect();
  const rect = focus.el.getBoundingClientRect();
  const above = rect.top - box.top + scroller.scrollTop - 34;
  const top = Math.max(8, above);
  const rawLeft = rect.left - box.left + scroller.scrollLeft;
  const left = Math.max(
    12,
    Math.min(rawLeft, Math.max(12, scroller.clientWidth - 320)),
  );
  const [sid, entryId] = focus.block.split(":");

  const leave = () => {
    (document.activeElement as HTMLElement | null)?.blur();
    onDone();
  };

  // A point of this CV becomes one of the entry's in the profile; an adapted
  // wording replaces the profile's.
  const adopt = () => {
    const beforeProfile = structuredClone(getStore().profile);
    const beforeDoc = structuredClone(doc);
    const point = /^([^:]+):([^:]+):b:(x-.+)$/.exec(field.key);
    if (point) {
      const [, section, entry, localId] = point;
      const id = adoptBullet(section, entry, lang, field.value);
      if (!id) return toastError(new Error(t("editor.thisPointCantGoInto")));
      updateCv((d) => {
        const swapped = cvEdit.updateEntry(
          d,
          profile,
          section,
          entry,
          (e, bullets) => ({
            ...e,
            bullets: bullets.map((b) => (b === localId ? id : b)),
          }),
        );
        const text = { ...swapped.text };
        delete text[bulletKey(section, entry, localId)];
        return { ...swapped, text };
      });
    } else {
      const missed = adoptWordings([
        { key: field.key, lang, text: field.value },
      ]);
      if (missed.length)
        return toastError(new Error(t("editor.thisTextCantGoInto")));
      updateCv((d) => cvEdit.resetText(d, field.key, lang));
    }
    leave();
    undoToast(t("editor.savedToYourProfileYour"), () => {
      saveProfile(beforeProfile);
      updateCv(() => beforeDoc);
    });
  };

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: keeps the caret in the text while clicking the pill
    <div
      className="absolute z-20 flex animate-pop items-center gap-0.5 rounded-md border border-line bg-surface p-0.5 shadow-md"
      style={{ top, left }}
      onMouseDown={(e) => e.preventDefault()}
    >
      {showReset && (
        <button
          type="button"
          className={btn}
          title={t("editor.resetToProfileText")}
          onClick={() => {
            updateCv((d) => cvEdit.resetText(d, field.key, lang));
            leave();
          }}
        >
          <Icon name="restore" size="xs" />
          {t("editor.resetToProfile")}
        </button>
      )}
      {canAdopt && (
        <button
          type="button"
          className={btn}
          title={t("editor.saveThisWordingToYour")}
          onClick={adopt}
        >
          <Icon name="profile" size="xs" />
          {t("editor.saveToProfile")}
        </button>
      )}
      {bullet && (
        <button
          type="button"
          className={cn(btn, "hover:bg-red-soft hover:text-red")}
          title={
            local
              ? t("profile.deleteThisPoint")
              : t("editor.removeThisPointFromThis")
          }
          onClick={() => {
            updateCv((d) =>
              cvEdit.removeBullet(d, profile, sid, entryId, bullet),
            );
            onDone();
          }}
        >
          <Icon name="x" size="xs" />
          {local ? t("common.delete") : t("common.remove")}
        </button>
      )}
    </div>
  );
}
