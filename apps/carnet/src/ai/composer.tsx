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
import styles from "./assistant.module.css";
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
      <div className={styles.starterCards}>
        {list.map((s) => (
          <button
            key={s.id}
            type="button"
            onClick={() => onPick(s.message)}
            className={styles.starterCard}
          >
            <span className={styles.starterCardLabel}>{s.label}</span>
            <Icon
              name="arrowRight"
              size="xs"
              className={styles.starterCardArrow}
            />
          </button>
        ))}
      </div>
    );
  }
  return (
    <div className={styles.starterChips}>
      {list.map((s) => (
        <button
          key={s.id}
          type="button"
          aria-pressed={
            selected === undefined ? undefined : selected === s.message
          }
          onClick={() => onPick(s.message)}
          className={cn(
            styles.starterChip,
            selected === s.message && styles.starterChipSelected,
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
      className={styles.modelPopover}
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
          className={styles.modelTrigger}
          {...p}
        >
          <span className={styles.truncate}>
            {modelLabel(target.provider, target.model)}
          </span>
          <Icon name="chevronDown" size="xs" className={styles.mutedIcon} />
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
                      styles.modelItem,
                      active && styles.modelItemActive,
                    )}
                  >
                    <span className={styles.modelCheckSlot}>
                      {active && <Icon name="check" size="xs" />}
                    </span>
                    <span className={styles.modelText}>
                      <span
                        className={cn(
                          styles.modelLabel,
                          active && styles.modelLabelActive,
                        )}
                      >
                        {m.label}
                      </span>
                      {m.note && (
                        <span className={styles.modelNote}>{t(m.note)}</span>
                      )}
                    </span>
                    {cost && <span className={styles.modelCost}>{cost}</span>}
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
      className={styles.composerForm}
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      {hint && <p className={styles.composerHint}>{hint}</p>}
      <div
        className={cn(
          styles.composerBox,
          disabled && styles.composerBoxDisabled,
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
          className={styles.composerTextarea}
        />
        <div className={styles.composerBar}>
          <div className={styles.composerLeft}>
            <ModelSwitcher target={target} busy={busy} />
            {onPaste && (
              <IconButton
                icon="copy"
                size="sm"
                label={t("ai.pasteMode")}
                onClick={onPaste}
                className={styles.pasteBtn}
              />
            )}
          </div>
          <div className={styles.composerRight}>
            {busy ? (
              <button
                type="button"
                onClick={stop}
                aria-label={t("common.stop")}
                title={t("common.stop")}
                className={styles.stopBtn}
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
                  styles.sendBtn,
                  canSend ? styles.sendBtnActive : styles.sendBtnDisabled,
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
