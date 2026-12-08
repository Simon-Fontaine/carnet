/**
 * Document colours. Round swatches: the favourites (Réglages), then one more
 * for any other colour, which opens the browser's colour picker. Colours too
 * light to read on white paper (WCAG AA, 4.5:1) are refused with a note.
 *
 * - The editors pick the document's own colour, and can keep a new one as a
 *   favourite.
 * - Réglages picks the default for new documents, adds and removes favourites.
 */
import { cn } from "@carnet/core/cn";
import { DEFAULT_ACCENT } from "@carnet/core/cv";
import { type KeyboardEvent, useEffect, useRef, useState } from "react";
import { type StringKey, t } from "~/i18n";
import styles from "./accent-picker.module.css";
import { Icon } from "./icons";

/** Dark enough to read as text on white (WCAG AA, 4.5:1). */
export function readableOnWhite(hex: string) {
  if (!/^#[0-9a-f]{6}$/i.test(hex)) return false;
  const channel = (i: number) => {
    const c = Number.parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  const luminance =
    0.2126 * channel(0) + 0.7152 * channel(1) + 0.0722 * channel(2);
  return 1.05 / (luminance + 0.05) >= 4.5;
}

const presetNames: Record<string, StringKey> = {
  [DEFAULT_ACCENT]: "accent.black",
  "#1f4e8c": "accent.blue",
  "#1d6b73": "accent.teal",
  "#2f6b4f": "accent.green",
  "#8c2f39": "accent.burgundy",
  "#5b3f8c": "accent.purple",
};

/** A preset's name, or the colour's code. */
export function colourName(hex: string) {
  const key = presetNames[hex];
  return key ? t(key) : hex.toUpperCase();
}

const rainbow =
  "conic-gradient(#d23b3b, #e0a526, #3f9b4f, #2f73c8, #7a4bc0, #d23b3b)";

export function AccentPicker({
  value,
  favourites,
  onPick,
  onAdd,
  onRemove,
  label,
  compact = false,
  disabled = false,
}: {
  /** The chosen colour. */
  value: string;
  favourites: string[];
  /** A colour was picked; `final` is false while the colour picker is moved. */
  onPick: (hex: string, final: boolean) => void;
  /** Offered for a colour that is not a favourite yet. */
  onAdd?: (hex: string) => void;
  /** Offered on each favourite but the chosen one. */
  onRemove?: (hex: string) => void;
  label: string;
  compact?: boolean;
  disabled?: boolean;
}) {
  const chosen = value.toLowerCase();
  const custom = !favourites.includes(chosen);
  // The colour being tried in the browser's picker, refused if too light.
  const [trying, setTrying] = useState(chosen);
  useEffect(() => setTrying(chosen), [chosen]);
  const tooLight = !readableOnWhite(trying);

  // The colour input's "change" (picker closed) is not React's onChange.
  const input = useRef<HTMLInputElement>(null);
  const latest = useRef(onPick);
  latest.current = onPick;
  useEffect(() => {
    const el = input.current;
    if (!el) return;
    const done = () => {
      const hex = el.value.toLowerCase();
      if (readableOnWhite(hex)) latest.current(hex, true);
    };
    el.addEventListener("change", done);
    return () => el.removeEventListener("change", done);
  }, []);

  const swatchKeyDown = (
    event: KeyboardEvent<HTMLButtonElement>,
    index: number,
  ) => {
    const n = favourites.length;
    if (n <= 1) return;
    let to = -1;
    if (event.key === "ArrowRight" || event.key === "ArrowDown")
      to = (index + 1) % n;
    else if (event.key === "ArrowLeft" || event.key === "ArrowUp")
      to = (index - 1 + n) % n;
    else if (event.key === "Home") to = 0;
    else if (event.key === "End") to = n - 1;
    if (to < 0) return;
    event.preventDefault();
    const target = favourites[to];
    if (!target) return;
    onPick(target, true);
    const radios = event.currentTarget
      .closest('[role="radiogroup"]')
      ?.querySelectorAll<HTMLElement>('[role="radio"]');
    radios?.[to]?.focus();
  };

  return (
    <div className={styles.root}>
      <div
        role="radiogroup"
        aria-label={label}
        data-compact={compact ? "" : undefined}
        className={styles.group}
      >
        {favourites.map((hex, index) => (
          <span key={hex} className={styles.swatchWrap}>
            {/* biome-ignore lint/a11y/useSemanticElements: round colour swatches */}
            <button
              type="button"
              role="radio"
              aria-checked={hex === chosen}
              aria-label={colourName(hex)}
              title={colourName(hex)}
              tabIndex={hex === chosen || (custom && index === 0) ? 0 : -1}
              disabled={disabled}
              data-compact={compact ? "" : undefined}
              data-chosen={hex === chosen ? "" : undefined}
              onClick={() => onPick(hex, true)}
              onKeyDown={(event) => swatchKeyDown(event, index)}
              className={cn(styles.swatch, styles.swatchBtn)}
              style={{ background: hex }}
            />
            {onRemove && favourites.length > 1 && (
              <button
                type="button"
                aria-label={t("accent.removeFromFavouritesNamed", {
                  name: colourName(hex),
                })}
                title={t("accent.removeFromFavourites")}
                onClick={() => onRemove(hex)}
                className={styles.removeBtn}
              >
                {/* A small badge in a 24 px target, so a finger can hit it. */}
                <span className={styles.removeBadge}>
                  <Icon name="x" size="xs" />
                </span>
              </button>
            )}
          </span>
        ))}
        <label
          title={t("accent.otherColour")}
          data-compact={compact ? "" : undefined}
          data-chosen={custom ? "" : undefined}
          className={cn(styles.swatch, styles.customLabel)}
          style={{ background: custom ? chosen : rainbow }}
        >
          {!custom && (
            <span className={styles.customInner}>
              <Icon name="plus" size="xs" />
            </span>
          )}
          <input
            ref={input}
            type="color"
            disabled={disabled}
            aria-label={t("accent.otherColour")}
            value={trying}
            onChange={(e) => {
              const hex = e.target.value.toLowerCase();
              setTrying(hex);
              if (readableOnWhite(hex)) onPick(hex, false);
            }}
            className={styles.colorInput}
          />
        </label>
      </div>
      {tooLight ? (
        <p data-compact={compact ? "" : undefined} className={styles.tooLight}>
          {t("accent.tooLight")}
        </p>
      ) : (
        custom &&
        onAdd && (
          <button
            type="button"
            disabled={disabled}
            data-compact={compact ? "" : undefined}
            onClick={() => onAdd(chosen)}
            className={styles.addFavBtn}
          >
            <Icon name="plus" size="xs" />
            {t("accent.addToFavourites")}
          </button>
        )
      )}
    </div>
  );
}
