/**
 * Document and content language picker: built-in support for FR, EN, NL, DE,
 * plus any language already used in the user's profile and custom BCP-47 codes.
 */
import { cn } from "@carnet/core/cn";
import {
  docLangs,
  isLang,
  type Lang,
  langName,
  nativeLangName,
} from "@carnet/core/text";
import { useState } from "react";
import { t, useUiLang } from "~/i18n";
import { Icon } from "./icons";
import { MenuItem, MenuLabel, MenuSeparator, Popover } from "./overlays";
import { Button, Input } from "./ui";

/** Common options list: built-in doc languages + any extra active codes, deduplicated. */
export function contentLangOptions(extra: readonly Lang[] = []): Lang[] {
  const seen = new Set<Lang>(docLangs);
  for (const code of extra) if (isLang(code)) seen.add(code);
  return [...seen];
}

/** Label of a content language in the UI language (e.g. "Français", "Dutch"). */
export function displayLang(code: Lang, ui: Lang): string {
  const name = langName(code, ui);
  return name.charAt(0).toUpperCase() + name.slice(1);
}

/**
 * Compact popover picker for choosing a document or application language
 * (scales cleanly from 2 to N languages, with optional custom ISO code entry).
 */
export function LangPicker({
  value,
  onChange,
  options,
  label,
  disabled,
  compact,
  align = "end",
  className,
}: {
  value: Lang;
  onChange: (lang: Lang) => void;
  options?: readonly Lang[];
  label: string;
  disabled?: boolean;
  compact?: boolean;
  align?: "start" | "end";
  className?: string;
}) {
  const ui = useUiLang();
  const list = contentLangOptions([value, ...(options ?? [])]);
  const [custom, setCustom] = useState("");
  const [customOpen, setCustomOpen] = useState(false);

  const normalized = custom.trim().toLowerCase().replace(/_/, "-");
  const formatted = normalized.includes("-")
    ? `${normalized.split("-")[0]}-${normalized.split("-")[1].toUpperCase()}`
    : normalized;
  const customValid = isLang(formatted);

  return (
    <Popover
      align={align}
      button={(props) => (
        <button
          type="button"
          {...props}
          disabled={disabled}
          aria-label={label}
          title={`${label}: ${displayLang(value, ui)}`}
          className={cn(
            "inline-flex items-center gap-1.5 rounded-md border border-line bg-surface font-medium text-ink shadow-xs transition-colors hover:border-line-strong disabled:pointer-events-none disabled:opacity-60",
            compact ? "h-7 px-2 text-xs" : "h-8 px-2.5 text-sm",
            className,
          )}
        >
          <span className="font-semibold uppercase">{value}</span>
          {!compact && (
            <span className="text-ink-2">{displayLang(value, ui)}</span>
          )}
          <Icon name="chevronDown" size="xs" className="text-ink-3" />
        </button>
      )}
    >
      {(close) => (
        <div className="min-w-44">
          <MenuLabel>{label}</MenuLabel>
          {list.map((code) => (
            <MenuItem
              key={code}
              onSelect={() => {
                close();
                setCustomOpen(false);
                onChange(code);
              }}
            >
              <span className="flex items-center gap-2">
                <span className="w-7 text-xs font-semibold text-ink-3 uppercase">
                  {code}
                </span>
                <span className="flex-1 truncate">
                  {displayLang(code, ui)}
                </span>
                {nativeLangName(code).toLowerCase() !==
                  displayLang(code, ui).toLowerCase() && (
                  <span className="text-xs text-ink-3" lang={code}>
                    {nativeLangName(code)}
                  </span>
                )}
                {code === value && (
                  <Icon name="check" size="sm" className="text-accent" />
                )}
              </span>
            </MenuItem>
          ))}
          <MenuSeparator />
          {customOpen ? (
            <form
              className="flex items-center gap-1.5 px-2 py-1.5"
              onSubmit={(e) => {
                e.preventDefault();
                if (!customValid) return;
                onChange(formatted);
                setCustom("");
                setCustomOpen(false);
                close();
              }}
            >
              <Input
                autoFocus
                value={custom}
                onChange={(e) => setCustom(e.target.value)}
                placeholder="es, it, pt…"
                aria-label={t("Code de langue (ISO)", "Language code (ISO)")}
                className="h-7 w-24 text-sm"
                maxLength={8}
              />
              <Button
                size="sm"
                variant="primary"
                type="submit"
                disabled={!customValid}
              >
                OK
              </Button>
            </form>
          ) : (
            <MenuItem icon="plus" onSelect={() => setCustomOpen(true)}>
              {t("Autre langue…", "Other language…")}
            </MenuItem>
          )}
        </div>
      )}
    </Popover>
  );
}
