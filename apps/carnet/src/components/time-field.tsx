/**
 * Time field accepting typed text ("14h30", "14:30") with a half-hour picker.
 */
import { cn } from "@carnet/core/cn";
import { useEffect, useRef, useState } from "react";
import { t } from "~/i18n";
import { parseTime } from "~/lib/dates";
import { fieldClass, Picker, pad2, triggerClass } from "./date-field-shared";
import { Icon } from "./icons";
import { usePopover } from "./overlays";

const TIME_SLOTS: string[] = [];
for (let h = 8; h <= 19; h++) {
  TIME_SLOTS.push(`${pad2(h)}:00`);
  if (h < 19) TIME_SLOTS.push(`${pad2(h)}:30`);
}

export function TimeField({
  id,
  value,
  onChange,
  className,
  inline,
}: {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  className?: string;
  /** Among inline values (inline-field.tsx): text until focused. */
  inline?: boolean;
}) {
  const [text, setText] = useState(value);
  const [focused, setFocused] = useState(false);
  const picker = usePopover();
  const open = picker.open;
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!focused) setText(value);
  }, [value, focused]);

  const parsed = parseTime(text);
  const invalid = parsed === null && text.trim() !== "";

  return (
    <div
      className={cn(
        "group/field",
        inline && "pointer-fine:-mx-2.25",
        className,
      )}
    >
      <div ref={wrapRef} className="relative">
        <input
          id={id}
          value={text}
          placeholder={inline && !focused ? t("common.add") : "hh:mm"}
          autoComplete="off"
          aria-invalid={invalid || undefined}
          onFocus={() => setFocused(true)}
          onChange={(e) => setText(e.target.value)}
          onBlur={() => {
            setFocused(false);
            if (parsed !== null) {
              setText(parsed);
              if (parsed !== value) onChange(parsed);
            }
          }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown" && !open) {
              e.preventDefault();
              picker.onOpenChange(true);
            }
          }}
          className={cn(fieldClass(inline, invalid), "tabular-nums")}
        />
        <button
          type="button"
          aria-label={t("dateField.pickATime")}
          aria-haspopup="dialog"
          aria-expanded={open}
          title={t("dateField.time")}
          popoverTarget={picker.id}
          className={triggerClass(inline, open)}
        >
          <Icon name="clock" size="sm" />
        </button>
      </div>

      <Picker
        state={picker}
        anchor={wrapRef}
        label={t("dateField.pickATime")}
        className="w-46"
      >
        <div className="scrollbar-thin grid max-h-52 grid-cols-2 gap-1 overflow-y-auto pr-0.5">
          {TIME_SLOTS.map((slot) => {
            const active = value === slot;
            return (
              <button
                key={slot}
                type="button"
                aria-pressed={active}
                onClick={() => {
                  onChange(slot);
                  setText(slot);
                  picker.onOpenChange(false);
                }}
                className={cn(
                  "h-7 rounded-md text-sm tabular-nums transition-colors",
                  active
                    ? "bg-accent font-semibold text-accent-ink"
                    : "text-ink hover:bg-hover",
                )}
              >
                {slot}
              </button>
            );
          })}
        </div>
        {value && (
          <div className="mt-2 flex justify-end border-t border-line pt-1.5 text-xs">
            <button
              type="button"
              onClick={() => {
                onChange("");
                setText("");
                picker.onOpenChange(false);
              }}
              className="rounded-xs px-2 py-0.5 text-ink-3 transition-colors hover:bg-hover hover:text-ink"
            >
              {t("common.clear")}
            </button>
          </div>
        )}
      </Picker>

      {invalid && !focused && (
        <p role="alert" className="mt-1 text-xs text-red">
          {t("dateField.format1430")}
        </p>
      )}
    </div>
  );
}
