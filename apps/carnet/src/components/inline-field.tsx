/**
 * A value shown as text that becomes a field when clicked, and saves itself
 * when you leave it (Enter or a click elsewhere). Escape cancels.
 *
 * The text and the field share one box (`styles.box`): the value's text stays
 * aligned with its label, and nothing moves when editing starts.
 */

import { cn } from "@carnet/core/cn";
import { type ReactNode, useEffect, useId, useRef, useState } from "react";
import { t } from "~/i18n";
import { DateField } from "./date-field";
import { Icon } from "./icons";
import styles from "./inline-field.module.css";
import { attempt, toastError } from "./overlays";
import { TimeField } from "./time-field";
import { OptionalMark } from "./ui";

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
      className={cn(styles.box, styles.editing, styles.textarea)}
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
      className={cn(styles.box, styles.editing, styles.input)}
    />
  );

  return (
    <div>
      {label && (
        <div className={styles.label}>
          {label}
          {optional && <OptionalMark />}
        </div>
      )}
      {editing ? (
        field
      ) : (
        <button
          type="button"
          data-inline-field=""
          onClick={() => setEditing(true)}
          title={
            hint ??
            (label
              ? t("inlineField.edit", { value: label.toLowerCase() })
              : t("common.edit"))
          }
          className={cn(
            styles.box,
            styles.trigger,
            multiline ? styles.triggerMulti : styles.triggerSingle,
            !value && (fallback ? styles.fallback : styles.empty),
          )}
        >
          {multiline ? (
            value ? (
              (display ?? value)
            ) : (
              fallback || placeholder
            )
          ) : (
            <span className={styles.truncate}>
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
      <div className={styles.label}>{label}</div>
      {/* Looks like the other values until hovered, in the same box. */}
      <span className={styles.selectWrap}>
        <select
          aria-label={label}
          value={value}
          onChange={(e) => attempt(() => onSave(e.target.value as T))}
          className={styles.select}
        >
          {options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
        <Icon name="chevronDown" size="sm" className={styles.selectCaret} />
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
      <label htmlFor={id} className={styles.labelBlock}>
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
      <label htmlFor={id} className={styles.labelBlock}>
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
