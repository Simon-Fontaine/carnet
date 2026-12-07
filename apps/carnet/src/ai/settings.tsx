/**
 * Réglages › Assistant: calm, active-first AI provider settings.
 * Surfaces the active connection and model upfront, expands only one direct
 * provider's key form at a time, and moves security/copy-paste guidance into
 * an accessible InfoPopover.
 */
import { cn } from "@carnet/core/cn";
import { type FormEvent, useEffect, useState } from "react";
import { Icon } from "~/components/icons";
import { InfoPopover } from "~/components/info-popover";
import { toast, toastError } from "~/components/overlays";
import {
  Badge,
  Button,
  ButtonLink,
  Card,
  Checkbox,
  Field,
  Input,
  Select,
} from "~/components/ui";
import { t, useUiLang } from "~/i18n";
import {
  type Connection,
  checkKey,
  forgetKey,
  keyProblem,
  saveKey,
  setPrefs,
  startOpenRouter,
  useConnection,
} from "./connection";
import styles from "./flows.module.css";
import {
  modelLabel,
  type ProviderId,
  providerIds,
  providers,
  typicalCost,
} from "./providers";

const blurbs: Record<ProviderId, () => string> = {
  openrouter: () => t("ai.theSimplestOneAccountFor"),
  anthropic: () => t("ai.claudeWithAKeyFrom"),
  openai: () => t("ai.gptWithAKeyFrom"),
  gemini: () => t("ai.geminiWithAKeyFrom"),
};

function ModelChoice({
  id,
  connection,
}: {
  id: ProviderId;
  connection: Connection;
}) {
  const lang = useUiLang();
  const info = providers[id];
  const model =
    info.models.find((m) => m.id === connection.prefs.models[id]) ??
    info.models[0];
  const price = typicalCost(id, model.id, lang);
  return (
    <div className={styles.modelRow}>
      <Field label={t("ai.model")} className={styles.modelField}>
        <Select
          value={model.id}
          onChange={(e) =>
            setPrefs({
              models: { ...connection.prefs.models, [id]: e.target.value },
            })
          }
        >
          {info.models.map((m) => (
            <option key={m.id} value={m.id}>
              {m.label}
              {m.note ? ` (${t(m.note)})` : ""}
            </option>
          ))}
        </Select>
      </Field>
      {price && (
        <span className={styles.modelCostHint}>
          {t("ai.perMessage2", { price })}
        </span>
      )}
    </div>
  );
}

function KeyForm({ id, onSaved }: { id: ProviderId; onSaved?: () => void }) {
  const info = providers[id];
  const [key, setKey] = useState("");
  const [session, setSession] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const clean = key.trim();
    const problem = keyProblem(id, clean);
    if (problem) return setError(problem);
    setError("");
    setBusy(true);
    try {
      const checked = await checkKey(id, clean, new AbortController().signal);
      await saveKey(id, clean, session ? "session" : "saved");
      setPrefs({ provider: id });
      setKey("");
      onSaved?.();
      toast(
        checked === "ok"
          ? t("ai.isConnectedTheKeyWorks", { label: info.label })
          : t("ai.keySavedWithoutACheck", { label: info.label }),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className={styles.keyForm}>
      <div className={styles.keyRow}>
        <Field
          label={t("ai.apiKey", { label: info.label })}
          className={styles.keyInputField}
        >
          <Input
            type="password"
            value={key}
            onChange={(e) => {
              setKey(e.target.value);
              setError("");
            }}
            autoComplete="off"
            spellCheck={false}
            aria-invalid={Boolean(error)}
            placeholder={
              id === "gemini"
                ? "AQ.… / AIza…"
                : id === "anthropic"
                  ? "sk-ant-…"
                  : id === "openrouter"
                    ? "sk-or-…"
                    : "sk-…"
            }
          />
        </Field>
        <Button type="submit" busy={busy} disabled={!key.trim()}>
          {t("common.save")}
        </Button>
      </div>
      {error && (
        <p role="alert" className={styles.keyError}>
          <Icon name="warning" size="sm" className={styles.errorIcon} />
          {error}
        </p>
      )}
      <div className={styles.keyMeta}>
        <Checkbox
          checked={session}
          onChange={setSession}
          label={t("ai.forThisTabOnly")}
        />
        {info.keyUrl && (
          <ButtonLink
            href={info.keyUrl}
            size="sm"
            variant="ghost"
            icon="external"
          >
            {t("ai.createAKey")}
          </ButtonLink>
        )}
      </div>
      {id === "gemini" && (
        <p className={styles.providerNote}>
          {t("ai.freeTierOutsideTheEuropean")}
        </p>
      )}
    </form>
  );
}

function OpenRouterConnect({ onSaved }: { onSaved?: () => void }) {
  const [session, setSession] = useState(false);
  return (
    <div className={styles.orStack}>
      <div className={styles.orRow}>
        <Button
          variant="primary"
          onClick={() =>
            startOpenRouter(
              session ? "session" : "saved",
              "/settings#assistant",
            ).catch(toastError)
          }
        >
          {t("ai.signInWithOpenrouter")}
        </Button>
        <Checkbox
          checked={session}
          onChange={setSession}
          label={t("ai.forThisTabOnly")}
        />
      </div>
      <details className={styles.orDetails}>
        <summary className={styles.orSummary}>
          {t("ai.orPasteAnExistingOpenrouter")}
        </summary>
        <div className={styles.orFormWrap}>
          <KeyForm id="openrouter" onSaved={onSaved} />
        </div>
      </details>
    </div>
  );
}

/** Highlighted active provider block shown at the top once connected. */
function ActiveProvider({
  id,
  connection,
}: {
  id: ProviderId;
  connection: Connection;
}) {
  const info = providers[id];
  const place = connection.places[id];
  return (
    <li className={cn(styles.providerRow, styles.providerRowUsed)}>
      <div className={styles.providerTop}>
        <div className={styles.providerInfo}>
          <div className={styles.providerTitleRow}>
            <h3 className={styles.providerTitle}>{info.label}</h3>
            <Badge tone="green">{t("ai.inUse")}</Badge>
            <span className={styles.storageChip}>
              <Icon name="lock" size="xs" />
              {place === "session"
                ? t("ai.keyScopeTab")
                : t("ai.keyScopeBrowser")}
            </span>
          </div>
        </div>
        <div className={styles.providerActions}>
          <Button
            size="sm"
            variant="ghost"
            className={styles.disconnectBtn}
            onClick={() =>
              forgetKey(id)
                .then(() =>
                  toast(
                    t("ai.isDisconnectedFromThisBrowser", {
                      label: info.label,
                    }),
                  ),
                )
                .catch(toastError)
            }
          >
            {t("ai.disconnect")}
          </Button>
        </div>
      </div>
      <ModelChoice id={id} connection={connection} />
    </li>
  );
}

/** Compact provider list item: expands only its own connect form on click. */
function CompactProviderRow({
  id,
  connection,
  expanded,
  onToggleExpand,
  onSaved,
}: {
  id: ProviderId;
  connection: Connection;
  expanded: boolean;
  onToggleExpand: () => void;
  onSaved: () => void;
}) {
  const info = providers[id];
  const place = connection.places[id];
  const currentModel =
    info.models.find((m) => m.id === connection.prefs.models[id]) ??
    info.models[0];

  return (
    <li className={styles.providerRow}>
      <div className={styles.providerTop}>
        <div className={styles.providerInfo}>
          <div className={styles.providerTitleRow}>
            <h3 className={styles.providerTitle}>{info.label}</h3>
            {place && <Badge tone="grey">{t("ai.connected")}</Badge>}
            {id === "gemini" && !expanded && (
              <InfoPopover
                inline
                label={t("ai.aboutGeminiFreeTier")}
                align="start"
              >
                <p>{t("ai.freeTierOutsideTheEuropean")}</p>
              </InfoPopover>
            )}
          </div>
          <p className={styles.providerBlurb}>
            {place
              ? `${currentModel.label} · ${
                  place === "session"
                    ? t("ai.keyScopeTab")
                    : t("ai.keyScopeBrowser")
                }`
              : blurbs[id]()}
          </p>
        </div>
        <div className={styles.providerActions}>
          {place ? (
            <>
              <Button size="sm" onClick={() => setPrefs({ provider: id })}>
                {t("ai.use")}
              </Button>
              <Button
                size="sm"
                variant="ghost"
                className={styles.disconnectBtn}
                onClick={() =>
                  forgetKey(id)
                    .then(() =>
                      toast(
                        t("ai.isDisconnectedFromThisBrowser", {
                          label: info.label,
                        }),
                      ),
                    )
                    .catch(toastError)
                }
              >
                {t("ai.disconnect")}
              </Button>
            </>
          ) : (
            <Button
              size="sm"
              variant={expanded ? "ghost" : "secondary"}
              aria-expanded={expanded}
              onClick={onToggleExpand}
            >
              {expanded ? t("common.cancel") : t("ai.connectProvider")}
            </Button>
          )}
        </div>
      </div>
      {!place &&
        expanded &&
        (id === "openrouter" ? (
          <OpenRouterConnect onSaved={onSaved} />
        ) : (
          <KeyForm id={id} onSaved={onSaved} />
        ))}
    </li>
  );
}

export default function AiSettings() {
  useUiLang();
  const connection = useConnection();
  // /settings#assistant: this card loads after the page, so it scrolls itself.
  useEffect(() => {
    if (location.hash === "#assistant")
      document.getElementById("assistant")?.scrollIntoView({ block: "start" });
  }, []);

  const active = connection.active;
  const directIds = providerIds.filter((id) => id !== "openrouter");
  const otherIds = active
    ? providerIds.filter((id) => id !== active.provider)
    : directIds;
  const [showOthers, setShowOthers] = useState(false);
  const [expandedProvider, setExpandedProvider] = useState<ProviderId | null>(
    null,
  );

  const toggleExpand = (id: ProviderId) =>
    setExpandedProvider((cur) => (cur === id ? null : id));

  const statusBadge = active ? (
    <Badge tone="green">
      {providers[active.provider].label} ·{" "}
      {modelLabel(active.provider, active.model)}
    </Badge>
  ) : (
    <Badge tone="grey">{t("ai.notConnected")}</Badge>
  );

  return (
    <Card
      id="assistant"
      flush
      title={
        <span className={styles.cardTitleRow}>
          <span>{t("ai.aiAssistant")}</span>
          {statusBadge}
        </span>
      }
      className={styles.settingsAnchor}
      actions={
        <InfoPopover
          label={t("ai.aboutKeysAndCopyPaste")}
          title={t("ai.yourKeys")}
        >
          <p>{t("ai.theAssistantAlsoWorksBy")}</p>
          <ul className={styles.infoList}>
            <li>{t("ai.aKeyOnlyLeavesThis")}</li>
            <li>{t("ai.sharedComputerTickForThis")}</li>
            <li>
              {t("ai.setASpendingLimitWith")}
              <a
                href="https://openrouter.ai/settings/keys"
                target="_blank"
                rel="noreferrer"
                className={styles.accentLink}
              >
                openrouter.ai/settings/keys
              </a>
              ).
            </li>
          </ul>
        </InfoPopover>
      }
    >
      {active ? (
        <ul className={styles.activeSection}>
          <ActiveProvider id={active.provider} connection={connection} />
        </ul>
      ) : (
        <ul className={styles.providerList}>
          <li className={styles.providerRow}>
            <div className={styles.providerHead}>
              <h3 className={styles.providerTitle}>
                {providers.openrouter.label}
              </h3>
              <p className={styles.providerBlurb}>{blurbs.openrouter()}</p>
            </div>
            <OpenRouterConnect onSaved={() => setExpandedProvider(null)} />
          </li>
        </ul>
      )}

      <div className={styles.directBox}>
        <button
          type="button"
          aria-expanded={showOthers}
          onClick={() => setShowOthers((v) => !v)}
          className={styles.directToggle}
        >
          <span>
            {active ? t("ai.otherProviders") : t("ai.useADirectApiKey")}
          </span>
          <Icon
            name={showOthers ? "chevronDown" : "chevronRight"}
            size="sm"
            className={styles.directChevron}
          />
        </button>
        {showOthers && (
          <ul className={styles.providerListSurface}>
            {otherIds.map((id) => (
              <CompactProviderRow
                key={id}
                id={id}
                connection={connection}
                expanded={expandedProvider === id}
                onToggleExpand={() => toggleExpand(id)}
                onSaved={() => {
                  setExpandedProvider(null);
                  setShowOthers(false);
                }}
              />
            ))}
          </ul>
        )}
      </div>

      <p className={styles.pasteFooter}>{t("ai.copyPasteHint")}</p>
    </Card>
  );
}
