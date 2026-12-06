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
import { useEffect, useRef, useState } from "react";
import { t } from "~/i18n";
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

const presetNames: Record<string, [string, string]> = {
  [DEFAULT_ACCENT]: ["Noir", "Black"],
  "#1f4e8c": ["Bleu", "Blue"],
  "#1d6b73": ["Bleu-vert", "Teal"],
  "#2f6b4f": ["Vert", "Green"],
  "#8c2f39": ["Bordeaux", "Burgundy"],
  "#5b3f8c": ["Violet", "Purple"],
};

/** A preset's name, or the colour's code. */
export function colourName(hex: string) {
  const name = presetNames[hex];
  return name ? t(name[0], name[1]) : hex.toUpperCase();
}

/** One round swatch: a ring when chosen, the page's focus outline outside it. */
const swatchClass = (compact: boolean, chosen: boolean) =>
  cn(
    "relative block shrink-0 rounded-full transition-shadow duration-150",
    compact ? "size-6" : "size-8",
    chosen
      ? "ring-2 ring-ink ring-offset-2 ring-offset-surface"
      : "ring-1 ring-line hover:ring-2 hover:ring-line-strong",
  );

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

  return (
    <div className="flex flex-col gap-2">
      <div
        role="radiogroup"
        aria-label={label}
        className={cn(
          "flex flex-wrap items-center",
          compact ? "gap-2.5 p-1" : "gap-3.5 p-1",
        )}
      >
        {favourites.map((hex) => (
          <span key={hex} className="group/swatch relative">
            {/* biome-ignore lint/a11y/useSemanticElements: round colour swatches */}
            <button
              type="button"
              role="radio"
              aria-checked={hex === chosen}
              aria-label={colourName(hex)}
              title={colourName(hex)}
              disabled={disabled}
              onClick={() => onPick(hex, true)}
              className={cn(
                swatchClass(compact, hex === chosen),
                "focus-visible:outline-offset-4 disabled:opacity-50",
              )}
              style={{ background: hex }}
            />
            {onRemove && hex !== chosen && favourites.length > 1 && (
              <button
                type="button"
                aria-label={t(
                  `Retirer ${colourName(hex)} des favoris`,
                  `Remove ${colourName(hex)} from favourites`,
                )}
                title={t("Retirer des favoris", "Remove from favourites")}
                onClick={() => onRemove(hex)}
                className="absolute -top-2.5 -right-2.5 flex size-6 items-center justify-center rounded-full text-ink-2 opacity-0 transition-opacity group-hover/swatch:opacity-100 hover:text-ink focus-visible:opacity-100 pointer-coarse:opacity-100"
              >
                {/* A small badge in a 24 px target, so a finger can hit it. */}
                <span className="flex size-4 items-center justify-center rounded-full bg-surface shadow-sm ring-1 ring-line">
                  <Icon name="x" size="xs" />
                </span>
              </button>
            )}
          </span>
        ))}
        <label
          title={t("Autre couleur", "Other colour")}
          className={cn(
            swatchClass(compact, custom),
            "cursor-pointer has-[:disabled]:cursor-default has-[:disabled]:opacity-50 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-4 has-[:focus-visible]:outline-accent",
          )}
          style={{ background: custom ? chosen : rainbow }}
        >
          {!custom && (
            <span className="absolute inset-[3px] flex items-center justify-center rounded-full bg-surface text-ink-2">
              <Icon name="plus" size="xs" />
            </span>
          )}
          <input
            ref={input}
            type="color"
            disabled={disabled}
            aria-label={t("Autre couleur", "Other colour")}
            value={trying}
            onChange={(e) => {
              const hex = e.target.value.toLowerCase();
              setTrying(hex);
              if (readableOnWhite(hex)) onPick(hex, false);
            }}
            className="absolute inset-0 size-full cursor-pointer opacity-0 disabled:cursor-default"
          />
        </label>
      </div>
      {tooLight ? (
        <p className={cn("text-red", compact ? "text-xs" : "text-sm")}>
          {t(
            "Trop claire pour être lue sur du blanc : choisissez plus foncé.",
            "Too light to read on white: choose a darker one.",
          )}
        </p>
      ) : (
        custom &&
        onAdd && (
          <button
            type="button"
            disabled={disabled}
            onClick={() => onAdd(chosen)}
            className={cn(
              "flex items-center gap-1.5 self-start font-medium text-accent underline-offset-2 hover:underline disabled:opacity-50",
              compact ? "text-xs" : "text-sm",
            )}
          >
            <Icon name="plus" size="xs" />
            {t("Ajouter aux favoris", "Add to favourites")}
          </button>
        )
      )}
    </div>
  );
}
