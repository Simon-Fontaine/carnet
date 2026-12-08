/**
 * The assistant's panel chrome: header with New / Options / Close controls,
 * optional thread switcher subheader, first-use privacy notice, and connection
 * onboarding (OpenRouter, direct keys, or copy/paste mode).
 */
import { type ReactNode, useEffect, useState } from "react";
import { Icon } from "~/components/icons";
import {
  MenuItem,
  MenuSeparator,
  Popover,
  toastError,
} from "~/components/overlays";
import { Button, ButtonLink, IconButton, Spinner } from "~/components/ui";
import { isLocaleLoaded, loadLocale, t, uiLang, useUiLang } from "~/i18n";
import { navigate } from "~/router";
import styles from "./assistant.module.css";
import type { Target } from "./chat";
import { setPrefs, startOpenRouter, useConnection } from "./connection";
import { modelLabel, providers, typicalCost } from "./providers";

/** Items a conversation adds to the header's overflow menu. */
export type MenuItems = (close: () => void) => ReactNode;

export interface HeadOptions {
  /** Direct "New conversation" button in the top bar. */
  onNew?: () => void;
  /** Whether the "New conversation" button is active (non-empty & idle). */
  canNew?: boolean;
  /** Optional extra items in the overflow options menu. */
  items?: MenuItems;
  /** Optional subheader below the top bar (e.g. Editor thread switcher). */
  subheader?: ReactNode;
}

export type Head = (options?: HeadOptions) => ReactNode;

const estimate = (target: Target) =>
  typicalCost(target.provider, target.model, uiLang());

export function Notice({ target }: { target: Target }) {
  const name = providers[target.provider].label;
  const price = estimate(target);
  return (
    <div className={styles.notice}>
      <div className={styles.noticeHead}>
        <Icon name="lock" size="sm" className={styles.accentIcon} />
        <span>{t("ai.beforeYouStart")}</span>
      </div>
      <ul className={styles.noticeList}>
        <li>{t("ai.yourMessagesAndWhatThe", { name })}</li>
        <li>
          {t("ai.handlesThemUnderItsOwn", { name })}
          {price
            ? t("ai.perMessageWith", {
                price,
                model: modelLabel(target.provider, target.model),
              })
            : "."}
        </li>
        <li>{t("ai.theAssistantProposesYouDecide")}</li>
      </ul>
      <Button
        size="sm"
        variant="primary"
        className={styles.noticeBtn}
        onClick={() => setPrefs({ noticeSeen: true })}
      >
        {t("ai.gotIt")}
      </Button>
    </div>
  );
}

function Connect({ onPaste }: { onPaste: () => void }) {
  return (
    <div className={styles.connect}>
      <div className={styles.connectHero}>
        <span className={styles.connectIcon}>
          <Icon name="sparkles" size="lg" />
        </span>
        <p className={styles.connectBody}>{t("ai.connectAnAiToTalk")}</p>
      </div>
      <div className={styles.connectActions}>
        <Button
          variant="primary"
          className={styles.fullWidth}
          onClick={() =>
            void startOpenRouter("saved", location.pathname).catch(toastError)
          }
        >
          {t("ai.signInWithOpenrouter")}
        </Button>
        <p className={styles.connectHint}>{t("ai.oneAccountForClaudeGpt")}</p>
        <ButtonLink href="/settings#assistant" className={styles.fullWidth}>
          {t("ai.useAnAnthropicOpenaiOr")}
        </ButtonLink>
        <Button
          variant="ghost"
          icon="copy"
          className={styles.fullWidth}
          onClick={onPaste}
        >
          {t("ai.noConnectionCopyAndPaste")}
        </Button>
      </div>
    </div>
  );
}

export function Loading() {
  return (
    <div className={styles.loading}>
      <Spinner />
    </div>
  );
}

/**
 * The assistant's frame: a conversation with the AI connected, else a way to
 * connect one, or copy and paste with another AI chat.
 */
export function AssistantFrame({
  onClose,
  chat,
  paste,
}: {
  onClose: () => void;
  chat: (target: Target, head: Head, onPaste: () => void) => ReactNode;
  paste: (onBack: (() => void) | null) => ReactNode;
}) {
  useUiLang();
  const connection = useConnection();
  const [pasting, setPasting] = useState(false);
  // AI context sends English status/event labels even when the UI is in French.
  const [enReady, setEnReady] = useState(() => isLocaleLoaded("en"));
  useEffect(() => {
    if (enReady) return;
    let live = true;
    void loadLocale("en").then(() => {
      if (live) setEnReady(true);
    });
    return () => {
      live = false;
    };
  }, [enReady]);
  const active = connection.active;
  // The key is read when a request leaves, never kept in the page's state.
  const target: Target | null = active ? { ...active, key: "" } : null;

  const head: Head = (options) => (
    <div className={styles.headerWrap}>
      <header className={styles.header}>
        <Icon name="sparkles" size="sm" className={styles.accentIcon} />
        <div className={styles.headerText}>
          <h2 className={styles.headerTitle}>{t("nav.assistant")}</h2>
          {pasting && (
            <p className={styles.headerSub}>
              {t("ai.copyAndPasteWithAnother")}
            </p>
          )}
        </div>
        <div className={styles.headerActions}>
          {options?.onNew && (
            <IconButton
              icon="newChat"
              size="sm"
              label={t("ai.newConversation")}
              disabled={!options.canNew}
              onClick={options.onNew}
            />
          )}
          <Popover
            align="end"
            button={(p) => (
              <IconButton
                icon="more"
                size="sm"
                label={t("ai.assistantOptions")}
                {...p}
              />
            )}
          >
            {(close) => (
              <>
                {options?.items?.(close)}
                <MenuItem
                  icon="copy"
                  onSelect={() => {
                    close();
                    setPasting(!pasting);
                  }}
                >
                  {pasting
                    ? t("ai.backToConversation")
                    : t("ai.copyAndPasteWithAnother")}
                </MenuItem>
                <MenuSeparator />
                <MenuItem
                  icon="settings"
                  onSelect={() => {
                    close();
                    navigate("/settings#assistant");
                  }}
                >
                  {t("ai.assistantSettings")}
                </MenuItem>
              </>
            )}
          </Popover>
          <IconButton
            icon="x"
            size="sm"
            label={t("ai.closeTheAssistant")}
            onClick={onClose}
          />
        </div>
      </header>
      {options?.subheader && (
        <div className={styles.subheader}>{options.subheader}</div>
      )}
    </div>
  );

  return (
    <div className={styles.frameRoot}>
      {!enReady ? (
        <>
          {head()}
          <Loading />
        </>
      ) : pasting ? (
        <>
          {head()}
          {paste(target ? () => setPasting(false) : null)}
        </>
      ) : !connection.loaded ? (
        <>
          {head()}
          <Loading />
        </>
      ) : target ? (
        chat(target, head, () => setPasting(true))
      ) : (
        <>
          {head()}
          <Connect onPaste={() => setPasting(true)} />
        </>
      )}
    </div>
  );
}
