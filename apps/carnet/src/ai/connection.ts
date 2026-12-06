/**
 * How the assistant reaches an AI: the provider and model chosen (a
 * preference, in localStorage) and the key (a secret). A key is kept only in
 * this browser: in IndexedDB ("secrets", never exported nor synced), or for
 * this tab only (sessionStorage) when the person prefers. It is sent to its
 * provider and nowhere else.
 *
 * OpenRouter is connected with its OAuth PKCE flow: no key to copy, and the
 * key it issues carries a spending limit the person can change.
 */
import { useSyncExternalStore } from "react";
import { t } from "~/i18n";
import { idb } from "~/lib/db";
import { readPref, writePref } from "~/lib/prefs";
import {
  anthropicHeaders,
  type ProviderId,
  providerIds,
  providers,
} from "./providers";

export interface Prefs {
  provider: ProviderId | null;
  models: Partial<Record<ProviderId, string>>;
  /** The first-use notice was read. */
  noticeSeen: boolean;
}

const PREFS = "carnet-ai";
const defaults: Prefs = { provider: null, models: {}, noticeSeen: false };

function readPrefs(): Prefs {
  try {
    const raw = JSON.parse(readPref(PREFS) ?? "null") as Partial<Prefs> | null;
    if (!raw) return defaults;
    return {
      provider: providerIds.includes(raw.provider as ProviderId)
        ? (raw.provider as ProviderId)
        : null,
      models: typeof raw.models === "object" && raw.models ? raw.models : {},
      noticeSeen: raw.noticeSeen === true,
    };
  } catch {
    // A damaged value: the defaults.
    return defaults;
  }
}

export type KeyPlace = "saved" | "session";

interface State {
  prefs: Prefs;
  keys: Partial<Record<ProviderId, { key: string; place: KeyPlace }>>;
  loaded: boolean;
}

let state: State = { prefs: readPrefs(), keys: {}, loaded: false };
const listeners = new Set<() => void>();
const emit = (next: State) => {
  state = next;
  for (const listener of listeners) listener();
};

const sessionName = (provider: ProviderId) => `carnet-ai-key-${provider}`;

let loading: Promise<void> | null = null;
/** Read the keys once (IndexedDB is asynchronous). */
export function loadKeys(): Promise<void> {
  loading ??= (async () => {
    const keys: State["keys"] = {};
    for (const provider of providerIds) {
      const session = readPref(sessionName(provider), "tab");
      if (session) {
        keys[provider] = { key: session, place: "session" };
        continue;
      }
      const saved = await idb
        .get<{ key: string }>("secrets", provider)
        .catch(() => undefined);
      if (saved?.key) keys[provider] = { key: saved.key, place: "saved" };
    }
    emit({ ...state, keys, loaded: true });
  })();
  return loading;
}

export function setPrefs(patch: Partial<Prefs>) {
  const prefs = { ...state.prefs, ...patch };
  writePref(PREFS, JSON.stringify(prefs));
  emit({ ...state, prefs });
}

export async function saveKey(
  provider: ProviderId,
  key: string,
  place: KeyPlace,
) {
  const clean = key.trim();
  writePref(sessionName(provider), null, "tab");
  if (place === "session") {
    // Not writePref: with storage blocked, the key is refused, not lost.
    sessionStorage.setItem(sessionName(provider), clean);
    await idb.delete("secrets", provider);
  } else {
    await idb.put("secrets", provider, {
      key: clean,
      savedAt: new Date().toISOString(),
    });
  }
  emit({
    ...state,
    keys: { ...state.keys, [provider]: { key: clean, place } },
  });
}

/** "Déconnecter": the key is forgotten by this browser. */
export async function forgetKey(provider: ProviderId) {
  writePref(sessionName(provider), null, "tab");
  await idb.delete("secrets", provider);
  const keys = { ...state.keys };
  delete keys[provider];
  let prefs = state.prefs;
  if (prefs.provider === provider) {
    const next = providerIds.find((id) => Boolean(keys[id])) ?? null;
    prefs = { ...prefs, provider: next };
    writePref(PREFS, JSON.stringify(prefs));
  }
  emit({ ...state, keys, prefs });
}

export function keyOf(provider: ProviderId): string | null {
  return state.keys[provider]?.key ?? null;
}

/** A key pasted in the wrong field, cut short, or with spaces inside. */
export function keyProblem(provider: ProviderId, key: string): string | null {
  const owner =
    providerIds.find(
      (id) => id !== "openai" && providers[id].keyPattern?.test(key),
    ) ?? (providers.openai.keyPattern?.test(key) ? "openai" : undefined);
  if (owner && owner !== provider)
    return t(
      `Cette clé ressemble à une clé ${providers[owner].label}, pas ${providers[provider].label}.`,
      `This key looks like a ${providers[owner].label} key, not ${providers[provider].label}.`,
    );
  if (!owner || /\s/.test(key) || key.length < 20)
    return t(
      `Ce n'est pas une clé ${providers[provider].label} complète : copiez-la à nouveau, en entier.`,
      `This isn't a complete ${providers[provider].label} key: copy it again, in full.`,
    );
  return null;
}

const refused = (provider: ProviderId) =>
  new Error(
    t(
      `${providers[provider].label} refuse cette clé : vérifiez qu'elle est complète et toujours active.`,
      `${providers[provider].label} refuses this key: check that it's complete and still active.`,
    ),
  );

/**
 * Whether the provider accepts a key, at no cost: only the list of models is
 * asked for. Network trouble isn't the key's fault: it is then "unchecked".
 */
export async function checkKey(
  provider: ProviderId,
  key: string,
  signal: AbortSignal,
): Promise<"ok" | "unchecked"> {
  const url = {
    openrouter: "https://openrouter.ai/api/v1/key",
    anthropic: "https://api.anthropic.com/v1/models?limit=1",
    openai: "https://api.openai.com/v1/models",
    gemini:
      "https://generativelanguage.googleapis.com/v1beta/models?pageSize=1",
  }[provider];
  let response: Response;
  try {
    response = await fetch(url, {
      headers:
        provider === "anthropic"
          ? anthropicHeaders(key)
          : provider === "gemini"
            ? { "x-goog-api-key": key }
            : { Authorization: `Bearer ${key}` },
      signal,
    });
  } catch (error) {
    if (signal.aborted) throw error;
    return "unchecked";
  }
  // Google answers an unknown key with 400 (API_KEY_INVALID).
  if (
    response.status === 401 ||
    response.status === 403 ||
    (provider === "gemini" && response.status === 400)
  )
    throw refused(provider);
  return response.ok ? "ok" : "unchecked";
}

export function modelOf(provider: ProviderId): string {
  return state.prefs.models[provider] ?? providers[provider].models[0].id;
}

export interface Connection {
  prefs: Prefs;
  loaded: boolean;
  /** Where each provider's key is kept, if there is one. */
  places: Partial<Record<ProviderId, KeyPlace>>;
  /** The provider in use: chosen and holding a key. */
  active: { provider: ProviderId; model: string } | null;
}

function connection(s: State): Connection {
  const places: Connection["places"] = {};
  for (const id of providerIds) if (s.keys[id]) places[id] = s.keys[id]?.place;
  const provider = s.prefs.provider;
  return {
    prefs: s.prefs,
    loaded: s.loaded,
    places,
    active:
      provider && s.keys[provider]
        ? {
            provider,
            model: s.prefs.models[provider] ?? providers[provider].models[0].id,
          }
        : null,
  };
}

let cached: { from: State; value: Connection } | null = null;
export function getConnection(): Connection {
  if (cached?.from !== state)
    cached = { from: state, value: connection(state) };
  return cached.value;
}

export function useConnection(): Connection {
  return useSyncExternalStore((listener) => {
    listeners.add(listener);
    void loadKeys();
    return () => listeners.delete(listener);
  }, getConnection);
}

const PENDING = "carnet-openrouter";

const base64url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");

/** Leave for OpenRouter's sign-in page; it comes back to /connect/openrouter. */
export async function startOpenRouter(place: KeyPlace, returnTo: string) {
  const verifier = base64url(crypto.getRandomValues(new Uint8Array(32)));
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(verifier),
  );
  const state = base64url(crypto.getRandomValues(new Uint8Array(16)));
  sessionStorage.setItem(
    PENDING,
    JSON.stringify({ verifier, state, place, returnTo }),
  );
  const url = new URL("https://openrouter.ai/auth");
  url.searchParams.set("callback_url", `${location.origin}/connect/openrouter`);
  url.searchParams.set("code_challenge", base64url(new Uint8Array(digest)));
  url.searchParams.set("code_challenge_method", "S256");
  url.searchParams.set("state", state);
  url.searchParams.set("key_label", "Carnet");
  // A spending limit for this key, in dollars (the person can change it there).
  url.searchParams.set("limit", "5");
  location.assign(url.toString());
}

/** Back from OpenRouter: trade the one-time code for a key. */
export async function finishOpenRouter(
  search: URLSearchParams,
): Promise<string> {
  const raw = sessionStorage.getItem(PENDING);
  sessionStorage.removeItem(PENDING);
  const pending = raw
    ? (JSON.parse(raw) as {
        verifier: string;
        state: string;
        place: KeyPlace;
        returnTo: string;
      })
    : null;
  if (!pending)
    throw new Error(
      t(
        "Cette connexion n'a pas été demandée depuis cet onglet. Recommencez depuis Carnet.",
        "This connection wasn't started from this tab. Start again from Carnet.",
      ),
    );
  const code = search.get("code");
  if (!code || search.get("state") !== pending.state)
    throw new Error(
      t(
        "OpenRouter n'a pas confirmé la connexion. Recommencez.",
        "OpenRouter didn't confirm the connection. Try again.",
      ),
    );
  const response = await fetch("https://openrouter.ai/api/v1/auth/keys", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      code,
      code_verifier: pending.verifier,
      code_challenge_method: "S256",
    }),
  });
  if (!response.ok)
    throw new Error(
      t(
        `OpenRouter a refusé la connexion (${response.status}). Le code n'est valable que 10 minutes : recommencez.`,
        `OpenRouter refused the connection (${response.status}). The code is valid for 10 minutes only: try again.`,
      ),
    );
  const { key } = (await response.json()) as { key?: unknown };
  if (typeof key !== "string" || !key)
    throw new Error(
      t("OpenRouter n'a pas renvoyé de clé.", "OpenRouter sent no key."),
    );
  await saveKey("openrouter", key, pending.place);
  setPrefs({ provider: "openrouter" });
  return pending.returnTo.startsWith("/") ? pending.returnTo : "/settings";
}
