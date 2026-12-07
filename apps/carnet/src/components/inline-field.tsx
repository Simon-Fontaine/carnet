/**
 * A value shown as text that becomes a field when clicked, and saves itself
 * when you leave it (Enter or a click elsewhere). Escape cancels.
 *
 * The text and the field share one box (`box`): the value's text stays
 * aligned with its label, and nothing moves when editing starts.
 */

import { cn } from "@carnet/core/cn";
import { type ReactNode, useEffect, useId, useRef, useState } from "react";
import { t } from "~/i18n";
import { DateField } from "./date-field";
import { Icon } from "./icons";
import { attempt, toastError } from "./overlays";
import { TimeField } from "./time-field";
import { OptionalMark } from "./ui";

/** Same size and text position, shown or edited: border and padding included. */
const box =
  "pointer-fine:-mx-2.25 pointer-fine:w-[calc(100%+1.125rem)] block w-full rounded-md border px-2 text-left";
const editingBox =
  "border-accent bg-surface ring-2 ring-accent/25 focus:outline-none";

export function InlineField({
  label,
  value,
  fallback,
  onSave,
  placeholder = t("common.add"),
  multiline,
  type = "text",
  display,
  hint,
  optional,
}: {
  label: string;
  value: string;
  /** Active default value shown when `value` is empty (styled as live fallback, not a blank prompt). */
  fallback?: string;
  onSave: (value: string) => unknown;
  placeholder?: string;
  multiline?: boolean;
  type?: "text" | "url";
  display?: ReactNode;
  hint?: string;
  /** Can stay empty: says so after the label. */
  optional?: boolean;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);
  const ref = useRef<HTMLInputElement & HTMLTextAreaElement>(null);
  useEffect(() => {
    if (!editing) setDraft(value);
  }, [value, editing]);
  useEffect(() => {
    if (editing) ref.current?.focus();
  }, [editing]);

  const save = () => {
    setEditing(false);
    if (draft.trim() === value.trim()) return;
    try {
      onSave(draft.trim());
    } catch (error) {
      setDraft(value);
      toastError(error);
    }
  };

  const field = multiline ? (
    <textarea
      ref={ref}
      aria-label={label || placeholder}
      value={draft}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={save}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          setDraft(value);
          setEditing(false);
        }
      }}
      className={cn(
        box,
        editingBox,
        "min-h-8 resize-none py-1 field-sizing-content",
      )}
    />
  ) : (
    <input
      ref={ref}
      aria-label={label || placeholder}
      type={type}
      value={draft}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={save}
      onKeyDown={(e) => {
        if (e.key === "Enter") ref.current?.blur();
        if (e.key === "Escape") {
          setDraft(value);
          setEditing(false);
        }
      }}
      className={cn(box, editingBox, "h-8")}
    />
  );

  return (
    <div className="group">
      {label && (
        <div className="mb-0.5 text-sm text-ink-3">
          {label}
          {optional && <OptionalMark />}
        </div>
      )}
      {editing ? (
        field
      ) : (
        <button
          type="button"
          onClick={() => setEditing(true)}
          title={
            hint ??
            (label
              ? t("inlineField.edit", { value: label.toLowerCase() })
              : t("common.edit"))
          }
          className={cn(
            box,
            "border-transparent transition-colors hover:bg-hover pointer-coarse:border-line/70 pointer-coarse:bg-sunken/40",
            multiline
              ? "min-h-8 py-1 break-words whitespace-pre-wrap"
              : "flex h-8 items-center",
            !value && (fallback ? "text-ink-2 italic" : "text-ink-3"),
          )}
        >
          {multiline ? (
            value ? (
              (display ?? value)
            ) : (
              fallback || placeholder
            )
          ) : (
            <span className="min-w-0 flex-1 truncate">
              {value ? (display ?? value) : fallback || placeholder}
            </span>
          )}
        </button>
      )}
    </div>
  );
}

export function InlineSelect<T extends string>({
  label,
  value,
  options,
  onSave,
}: {
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onSave: (value: T) => unknown;
}) {
  return (
    <div>
      <div className="mb-0.5 text-sm text-ink-3">{label}</div>
      {/* Looks like the other values until hovered, in the same box. */}
      <span className="group/select relative block pointer-fine:-mx-2.25">
        <select
          aria-label={label}
          value={value}
          onChange={(e) => attempt(() => onSave(e.target.value as T))}
          className="h-8 w-full cursor-pointer appearance-none rounded-md border border-transparent bg-transparent pr-7 pl-2 text-ink transition-colors hover:bg-hover focus:border-accent focus:bg-surface focus:ring-2 focus:ring-accent/25 focus:outline-none pointer-coarse:border-line/70 pointer-coarse:bg-sunken/40"
        >
          {options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
        <Icon
          name="chevronDown"
          size="sm"
          className="pointer-events-none absolute top-1/2 right-2 -translate-y-1/2 text-ink-3 opacity-0 transition-opacity group-hover/select:opacity-100 pointer-coarse:opacity-100"
        />
      </span>
    </div>
  );
}

export function InlineDate({
  label,
  value,
  onSave,
  prefer = "past",
}: {
  label: string;
  value: string;
  onSave: (value: string) => unknown;
  prefer?: "past" | "future" | "near";
}) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="mb-0.5 block text-sm text-ink-3">
        {label}
      </label>
      <DateField
        id={id}
        inline
        value={value}
        prefer={prefer}
        onChange={(v) => attempt(() => onSave(v))}
      />
    </div>
  );
}

export function InlineTime({
  label,
  value,
  onSave,
}: {
  label: string;
  value: string;
  onSave: (value: string) => unknown;
}) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="mb-0.5 block text-sm text-ink-3">
        {label}
      </label>
      <TimeField
        id={id}
        inline
        value={value}
        onChange={(v) => attempt(() => onSave(v))}
      />
    </div>
  );
}
