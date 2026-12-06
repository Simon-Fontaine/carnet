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
import {
  type ProviderId,
  providerIds,
  providers,
  typicalCost,
} from "./providers";

const blurbs: Record<ProviderId, () => string> = {
  openrouter: () =>
    t("ai.theSimplestOneAccountFor"),
  anthropic: () =>
    t("ai.claudeWithAKeyFrom"),
  openai: () =>
    t("ai.gptWithAKeyFrom"),
  gemini: () =>
    t("ai.geminiWithAKeyFrom"),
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
      hint={
        price ? t("ai.perMessage2", { price }) : undefined
      }
      className="max-w-md"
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
    <form onSubmit={submit} className="flex flex-col gap-2">
      <div className="flex flex-wrap items-end gap-2">
        <Field
          label={t("ai.apiKey", { label: info.label })}
          className="min-w-60 flex-1"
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
                ? "AIza…"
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
        <p role="alert" className="flex items-start gap-1.5 text-sm text-red">
          <Icon name="warning" size="sm" className="mt-0.5 shrink-0" />
          {error}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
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
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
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
      <details className="text-sm">
        <summary className="cursor-pointer text-ink-2 hover:text-ink">
          {t("ai.orPasteAnExistingOpenrouter")}
        </summary>
        <div className="mt-2">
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
    <li
      className={cn(
        "flex flex-col gap-3 px-5 py-4",
        used && "bg-accent-soft/40",
      )}
    >
      <div className="flex flex-wrap items-start gap-x-3 gap-y-2">
        <div className="min-w-0 flex-1 basis-72">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="font-medium">{info.label}</h3>
            {used ? (
              <Badge tone="green">{t("ai.inUse")}</Badge>
            ) : place ? (
              <Badge tone="grey">{t("ai.connected")}</Badge>
            ) : null}
          </div>
          <p className="mt-0.5 text-sm text-ink-2">{blurbs[id]()}</p>
          {id === "gemini" && (
            <p className="mt-1.5 text-sm text-ink-3">
              {t("ai.freeTierOutsideTheEuropean")}
            </p>
          )}
        </div>
        {place && (
          <div className="flex items-center gap-2">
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
                      t("ai.isDisconnectedFromThisBrowser", { label: info.label }),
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
          <p className="flex items-center gap-1.5 text-sm text-ink-3">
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
      bodyClassName="px-0 pb-0"
    >
      <ul className="divide-y divide-line border-t border-line">
        <ProviderRow id="openrouter" connection={connection} />
      </ul>
      <div className="border-y border-line bg-sunken/40">
        <button
          type="button"
          aria-expanded={showDirect}
          onClick={() => setShowDirect((v) => !v)}
          className="flex w-full items-center justify-between gap-3 px-5 py-3 text-left text-sm font-medium text-ink-2 transition-colors hover:bg-hover hover:text-ink"
        >
          <span>
            {t("ai.useADirectApiKey")}
          </span>
          <Icon
            name={showDirect ? "chevronDown" : "chevronRight"}
            size="sm"
            className="shrink-0 text-ink-3"
          />
        </button>
        {showDirect && (
          <ul className="divide-y divide-line border-t border-line bg-surface">
            {directIds.map((id) => (
              <ProviderRow key={id} id={id} connection={connection} />
            ))}
          </ul>
        )}
      </div>
      <div className="grid gap-5 px-5 py-4 text-sm text-ink-2 md:grid-cols-2">
        <section>
          <h3 className="font-medium text-ink">
            {t("ai.withoutAKeyCopyAnd")}
          </h3>
          <p className="mt-1">
            {t("ai.theAssistantAlsoWorksBy")}
          </p>
        </section>
        <section>
          <h3 className="font-medium text-ink">{t("ai.yourKeys")}</h3>
          <ul className="mt-1 list-disc space-y-1 pl-4">
            <li>
              {t("ai.aKeyOnlyLeavesThis")}
            </li>
            <li>
              {t("ai.sharedComputerTickForThis")}
            </li>
            <li>
              {t("ai.setASpendingLimitWith")}
              <a
                href="https://openrouter.ai/settings/keys"
                target="_blank"
                rel="noreferrer"
                className="text-accent underline-offset-2 hover:underline"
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
