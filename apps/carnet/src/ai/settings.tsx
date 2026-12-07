/**
 * Réglages › Assistant: which AI the assistants talk to. Optional: all of
 * Carnet works without it, and copy and paste needs no key.
 */
import { cn } from "@carnet/core/cn";
import { type FormEvent, useEffect, useState } from "react";
import { Icon } from "~/components/icons";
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
    <Field
      label={t("ai.model")}
      hint={price ? t("ai.perMessage2", { price }) : undefined}
      className={styles.modelField}
    >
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
  );
}

function KeyForm({ id }: { id: ProviderId }) {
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
    </form>
  );
}

function OpenRouterConnect() {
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
          <KeyForm id="openrouter" />
        </div>
      </details>
    </div>
  );
}

function ProviderRow({
  id,
  connection,
}: {
  id: ProviderId;
  connection: Connection;
}) {
  const info = providers[id];
  const place = connection.places[id];
  const used = connection.prefs.provider === id && Boolean(place);
  return (
    <li className={cn(styles.providerRow, used && styles.providerRowUsed)}>
      <div className={styles.providerTop}>
        <div className={styles.providerInfo}>
          <div className={styles.providerTitleRow}>
            <h3 className={styles.providerTitle}>{info.label}</h3>
            {used ? (
              <Badge tone="green">{t("ai.inUse")}</Badge>
            ) : place ? (
              <Badge tone="grey">{t("ai.connected")}</Badge>
            ) : null}
          </div>
          <p className={styles.providerBlurb}>{blurbs[id]()}</p>
          {id === "gemini" && (
            <p className={styles.providerNote}>
              {t("ai.freeTierOutsideTheEuropean")}
            </p>
          )}
        </div>
        {place && (
          <div className={styles.providerActions}>
            {!used && (
              <Button size="sm" onClick={() => setPrefs({ provider: id })}>
                {t("ai.use")}
              </Button>
            )}
            <Button
              size="sm"
              variant="ghost"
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
        )}
      </div>
      {place ? (
        <>
          <p className={styles.keyHint}>
            <Icon name="lock" size="sm" />
            {place === "session"
              ? t("ai.keyKeptForThisTab")
              : t("ai.keyKeptInThisBrowser")}
          </p>
          <ModelChoice id={id} connection={connection} />
        </>
      ) : id === "openrouter" ? (
        <OpenRouterConnect />
      ) : (
        <KeyForm id={id} />
      )}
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

  const directIds = providerIds.filter((id) => id !== "openrouter");
  const hasDirect = directIds.some((id) => Boolean(connection.places[id]));
  const [showDirect, setShowDirect] = useState(hasDirect);
  useEffect(() => {
    if (hasDirect) setShowDirect(true);
  }, [hasDirect]);

  return (
    <Card
      id="assistant"
      title={t("ai.aiAssistant")}
      description={t("ai.optionalCarnetWorksWithoutIt")}
      bodyClassName={styles.cardBody}
    >
      <ul className={styles.providerList}>
        <ProviderRow id="openrouter" connection={connection} />
      </ul>
      <div className={styles.directBox}>
        <button
          type="button"
          aria-expanded={showDirect}
          onClick={() => setShowDirect((v) => !v)}
          className={styles.directToggle}
        >
          <span>{t("ai.useADirectApiKey")}</span>
          <Icon
            name={showDirect ? "chevronDown" : "chevronRight"}
            size="sm"
            className={styles.directChevron}
          />
        </button>
        {showDirect && (
          <ul className={styles.providerListSurface}>
            {directIds.map((id) => (
              <ProviderRow key={id} id={id} connection={connection} />
            ))}
          </ul>
        )}
      </div>
      <div className={styles.infoGrid}>
        <section>
          <h3 className={styles.infoTitle}>{t("ai.withoutAKeyCopyAnd")}</h3>
          <p className={styles.infoBody}>{t("ai.theAssistantAlsoWorksBy")}</p>
        </section>
        <section>
          <h3 className={styles.infoTitle}>{t("ai.yourKeys")}</h3>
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
        </section>
      </div>
    </Card>
  );
}
