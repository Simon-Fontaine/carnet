/**
 * Assistant composer, inline model switcher, and context-aware starter prompts.
 */
import { cn } from "@carnet/core/cn";
import { Fragment, type ReactNode, useState } from "react";
import { Icon } from "~/components/icons";
import {
  MenuItem,
  MenuLabel,
  MenuSeparator,
  Popover,
} from "~/components/overlays";
import { IconButton } from "~/components/ui";
import { t, uiLang, useUiLang } from "~/i18n";
import { navigate } from "~/router";
import type { Target } from "./chat";
import { setPrefs, useConnection } from "./connection";
import type { Starter } from "./prompt";
import { modelLabel, providerIds, providers, typicalCost } from "./providers";

const estimate = (target: Target) =>
  typicalCost(target.provider, target.model, uiLang());

/** Ready-made requests: tactile cards in the empty state, compact pills in paste mode. */
export function Starters({
  list,
  onPick,
  selected,
  variant = "chips",
}: {
  list: Starter[];
  onPick: (message: string) => void;
  selected?: string;
  variant?: "cards" | "chips";
}) {
  if (variant === "cards") {
    return (
      <div className="flex flex-col gap-1.5">
        {list.map((s) => (
          <button
            key={s.id}
            type="button"
            onClick={() => onPick(s.message)}
            className="group flex w-full items-center justify-between gap-2.5 rounded-lg border border-line bg-surface px-3 py-2.5 text-left text-sm text-ink shadow-sm transition-colors duration-150 hover:border-line-strong hover:bg-hover"
          >
            <span className="min-w-0 leading-snug">{s.label}</span>
            <Icon
              name="arrowRight"
              size="xs"
              className="shrink-0 text-ink-3 transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-accent"
            />
          </button>
        ))}
      </div>
    );
  }
  return (
    <div className="flex flex-wrap gap-1.5">
      {list.map((s) => (
        <button
          key={s.id}
          type="button"
          aria-pressed={
            selected === undefined ? undefined : selected === s.message
          }
          onClick={() => onPick(s.message)}
          className={cn(
            "rounded-full border px-3 py-1 text-left text-sm text-ink transition-colors",
            selected === s.message
              ? "border-accent bg-accent-soft"
              : "border-line bg-surface hover:border-line-strong hover:bg-hover",
          )}
        >
          {s.label}
        </button>
      ))}
    </div>
  );
}

/** Compact inline model switcher inside the composer toolbar. */
function ModelSwitcher({ target, busy }: { target: Target; busy: boolean }) {
  const lang = useUiLang();
  const connection = useConnection();
  const connected = providerIds.filter((pid) =>
    Boolean(connection.places[pid]),
  );
  const price = estimate(target);

  return (
    <Popover
      side="top"
      align="start"
      className="scrollbar-thin max-h-72 w-64 overflow-y-auto"
      button={(p) => (
        <button
          type="button"
          disabled={busy}
          aria-label={t("ai.chooseModel")}
          title={
            price
              ? `${providers[target.provider].label}${t("ai.perMessage", { price })}`
              : providers[target.provider].label
          }
          className="inline-flex h-7 max-w-48 items-center gap-1 rounded-sm px-2 text-xs font-medium text-ink-2 transition-colors duration-150 hover:bg-hover hover:text-ink disabled:opacity-50"
          {...p}
        >
          <span className="truncate">
            {modelLabel(target.provider, target.model)}
          </span>
          <Icon name="chevronDown" size="xs" className="shrink-0 text-ink-3" />
        </button>
      )}
    >
      {(close) => (
        <>
          {connected.map((pid, idx) => (
            <Fragment key={pid}>
              {idx > 0 && <MenuSeparator />}
              <MenuLabel>{providers[pid].label}</MenuLabel>
              {providers[pid].models.map((m) => {
                const active = pid === target.provider && m.id === target.model;
                const cost = typicalCost(pid, m.id, lang);
                return (
                  <button
                    key={m.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => {
                      setPrefs({
                        provider: pid,
                        models: { ...connection.prefs.models, [pid]: m.id },
                      });
                      close();
                    }}
                    className={cn(
                      "flex w-full items-start gap-2 rounded-sm px-2 py-1.5 text-left text-sm transition-colors hover:bg-hover pointer-coarse:py-2",
                      active && "bg-accent-soft/60",
                    )}
                  >
                    <span className="flex h-[1lh] w-3.5 shrink-0 items-center justify-center">
                      {active && (
                        <Icon name="check" size="xs" className="text-accent" />
                      )}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span
                        className={cn(
                          "block truncate text-ink",
                          active && "font-medium",
                        )}
                      >
                        {m.label}
                      </span>
                      {m.note && (
                        <span className="block text-xs text-ink-3">
                          {t(m.note)}
                        </span>
                      )}
                    </span>
                    {cost && (
                      <span className="shrink-0 text-xs text-ink-3 tabular-nums">
                        {cost}
                      </span>
                    )}
                  </button>
                );
              })}
            </Fragment>
          ))}
          <MenuSeparator />
          <MenuItem
            icon="settings"
            onSelect={() => {
              close();
              navigate("/settings#assistant");
            }}
          >
            {t("ai.manageModels")}
          </MenuItem>
        </>
      )}
    </Popover>
  );
}

/**
 * Unified composer box: borderless auto-resizing textarea on top, compact
 * toolbar underneath with inline Model Switcher, optional Paste Mode trigger,
 * and an always-visible solid Send / Stop button.
 */
export function Composer({
  target,
  send,
  busy,
  stop,
  disabled,
  hint,
  placeholder,
  onPaste,
}: {
  target: Target;
  /** False when the message couldn't go: it stays in the field. */
  send: (text: string) => boolean;
  busy: boolean;
  stop: () => void;
  disabled: boolean;
  hint?: ReactNode;
  placeholder: string;
  onPaste?: () => void;
}) {
  const [input, setInput] = useState("");
  const submit = () => {
    if (send(input)) setInput("");
  };
  const canSend = Boolean(input.trim()) && !disabled;

  return (
    <form
      className="border-t border-line bg-surface px-3 pt-2.5 pb-3"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      {hint && <p className="mb-2 text-xs text-ink-2">{hint}</p>}
      <div
        className={cn(
          "rounded-lg border transition-colors duration-150",
          disabled
            ? "border-line bg-sunken/70"
            : "border-line bg-surface shadow-sm hover:border-line-strong focus-within:border-accent focus-within:ring-2 focus-within:ring-accent/25",
        )}
      >
        <textarea
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (
              e.key === "Enter" &&
              !e.shiftKey &&
              !e.nativeEvent.isComposing
            ) {
              e.preventDefault();
              submit();
            }
          }}
          rows={1}
          maxLength={4000}
          disabled={disabled}
          aria-label={t("ai.messageToTheAssistant")}
          placeholder={placeholder}
          className="block max-h-40 min-h-10 w-full resize-none border-0 bg-transparent px-3 pt-2.5 pb-1 text-base leading-relaxed text-ink outline-none placeholder:text-ink-3 focus:outline-none focus-visible:outline-none disabled:text-ink-2 field-sizing-content"
        />
        <div className="flex items-center justify-between gap-2 px-1.5 pt-0.5 pb-1.5">
          <div className="flex min-w-0 items-center gap-0.5">
            <ModelSwitcher target={target} busy={busy} />
            {onPaste && (
              <IconButton
                icon="copy"
                size="sm"
                label={t("ai.pasteMode")}
                onClick={onPaste}
                className="rounded-sm"
              />
            )}
          </div>
          <div className="flex shrink-0 items-center">
            {busy ? (
              <button
                type="button"
                onClick={stop}
                aria-label={t("common.stop")}
                title={t("common.stop")}
                className="inline-flex size-7 items-center justify-center rounded-full bg-ink text-bg shadow-sm transition-colors duration-150 hover:bg-ink/85 pointer-coarse:size-8"
              >
                <Icon name="stop" size="xs" />
              </button>
            ) : (
              <button
                type="submit"
                disabled={!canSend}
                aria-label={t("ai.send")}
                title={t("ai.send")}
                className={cn(
                  "inline-flex size-7 items-center justify-center rounded-full transition-colors duration-150 pointer-coarse:size-8",
                  canSend
                    ? "bg-accent text-accent-ink shadow-sm hover:bg-accent-hover"
                    : "border border-line bg-sunken text-ink-3",
                )}
              >
                <Icon name="arrowUp" size="sm" />
              </button>
            )}
          </div>
        </div>
      </div>
    </form>
  );
}
