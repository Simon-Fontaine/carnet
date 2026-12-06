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
import { pick, t, useUiLang } from "~/i18n";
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
    t(
      "Le plus simple : un compte pour Claude, GPT, Gemini, Mistral…, payé à l'usage, sans clé à copier. Dépense plafonnée à 5 $, modifiable chez OpenRouter.",
      "The simplest: one account for Claude, GPT, Gemini, Mistral…, paid as you go, with no key to copy. Spending capped at $5, which you can change at OpenRouter.",
    ),
  anthropic: () =>
    t(
      "Claude, avec une clé de la console Anthropic, payée à l'usage.",
      "Claude, with a key from the Anthropic console, paid as you go.",
    ),
  openai: () =>
    t(
      "GPT, avec une clé de la plateforme OpenAI, payée à l'usage. Il n'ouvre pas les liens : collez le texte des offres.",
      "GPT, with a key from the OpenAI platform, paid as you go. It doesn't open links: paste an offer's text.",
    ),
  gemini: () =>
    t(
      "Gemini, avec une clé de Google AI Studio, qui a un niveau gratuit.",
      "Gemini, with a key from Google AI Studio, which has a free tier.",
    ),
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
      label={t("Modèle", "Model")}
      hint={
        price ? t(`${price} par message.`, `${price} per message.`) : undefined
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
            {m.note ? ` (${pick(m.note)})` : ""}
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
          ? t(
              `${info.label} est connecté : la clé fonctionne.`,
              `${info.label} is connected: the key works.`,
            )
          : t(
              `Clé enregistrée sans vérification (${info.label} ne répondait pas).`,
              `Key saved without a check (${info.label} wasn't answering).`,
            ),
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
          label={t(`Clé API ${info.label}`, `${info.label} API key`)}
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
          {t("Enregistrer", "Save")}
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
          label={t("Pour cet onglet seulement", "For this tab only")}
        />
        {info.keyUrl && (
          <ButtonLink
            href={info.keyUrl}
            size="sm"
            variant="ghost"
            icon="external"
          >
            {t("Créer une clé", "Create a key")}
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
          {t("Se connecter avec OpenRouter", "Sign in with OpenRouter")}
        </Button>
        <Checkbox
          checked={session}
          onChange={setSession}
          label={t("Pour cet onglet seulement", "For this tab only")}
        />
      </div>
      <details className="text-sm">
        <summary className="cursor-pointer text-ink-2 hover:text-ink">
          {t(
            "Ou coller une clé OpenRouter existante",
            "Or paste an existing OpenRouter key",
          )}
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
              <Badge tone="green">{t("Utilisé", "In use")}</Badge>
            ) : place ? (
              <Badge tone="grey">{t("Connecté", "Connected")}</Badge>
            ) : null}
          </div>
          <p className="mt-0.5 text-sm text-ink-2">{blurbs[id]()}</p>
          {id === "gemini" && (
            <p className="mt-1.5 text-sm text-ink-3">
              {t(
                "Niveau gratuit, hors Espace économique européen, Suisse et Royaume-Uni : Google peut se servir de ce qu'il reçoit pour améliorer ses produits, et des personnes peuvent le lire.",
                "Free tier, outside the European Economic Area, Switzerland and the UK: Google may use what it receives to improve its products, and people may read it.",
              )}
            </p>
          )}
        </div>
        {place && (
          <div className="flex items-center gap-2">
            {!used && (
              <Button size="sm" onClick={() => setPrefs({ provider: id })}>
                {t("Utiliser", "Use")}
              </Button>
            )}
            <Button
              size="sm"
              variant="ghost"
              onClick={() =>
                forgetKey(id)
                  .then(() =>
                    toast(
                      t(
                        `${info.label} est déconnecté de ce navigateur.`,
                        `${info.label} is disconnected from this browser.`,
                      ),
                    ),
                  )
                  .catch(toastError)
              }
            >
              {t("Déconnecter", "Disconnect")}
            </Button>
          </div>
        )}
      </div>
      {place ? (
        <>
          <p className="flex items-center gap-1.5 text-sm text-ink-3">
            <Icon name="lock" size="sm" />
            {place === "session"
              ? t(
                  "Clé gardée pour cet onglet seulement.",
                  "Key kept for this tab only.",
                )
              : t(
                  "Clé gardée dans ce navigateur.",
                  "Key kept in this browser.",
                )}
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
      title={t("Assistant IA", "AI assistant")}
      description={t(
        "Facultatif : Carnet fonctionne sans. Vos demandes partent de ce navigateur vers l'IA choisie, sans passer par Carnet.",
        "Optional: Carnet works without it. Your requests go from this browser to the AI you choose, never through Carnet.",
      )}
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
            {t(
              "Utiliser une clé API directe (Anthropic, OpenAI, Google Gemini)",
              "Use a direct API key (Anthropic, OpenAI, Google Gemini)",
            )}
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
            {t("Sans clé : le copier-coller", "Without a key: copy and paste")}
          </h3>
          <p className="mt-1">
            {t(
              "L'assistant marche aussi par copier-coller avec l'IA de votre choix (ChatGPT, Claude, Le Chat…), abonnement compris.",
              "The assistant also works by copy and paste with the AI of your choice (ChatGPT, Claude, Le Chat…), subscriptions included.",
            )}
          </p>
        </section>
        <section>
          <h3 className="font-medium text-ink">{t("Vos clés", "Your keys")}</h3>
          <ul className="mt-1 list-disc space-y-1 pl-4">
            <li>
              {t(
                "Une clé ne quitte ce navigateur que vers son fournisseur, jamais dans vos sauvegardes.",
                "A key only leaves this browser for its provider, never in your backups.",
              )}
            </li>
            <li>
              {t(
                "Ordinateur partagé ? Cochez « Pour cet onglet seulement ».",
                'Shared computer? Tick "For this tab only".',
              )}
            </li>
            <li>
              {t(
                "Fixez une limite de dépense chez le fournisseur. « Déconnecter » oublie la clé ici ; pour l'annuler, révoquez-la chez lui (OpenRouter : ",
                'Set a spending limit with the provider. "Disconnect" forgets the key here; to cancel it, revoke it there (OpenRouter: ',
              )}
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
