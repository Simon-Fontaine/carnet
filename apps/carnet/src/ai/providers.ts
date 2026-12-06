/**
 * The AI providers the assistant can talk to, straight from the browser.
 * Prices are in US dollars per million tokens, as the providers publish
 * them (December 2026); they only feed the cost estimate shown with each
 * message.
 */
import type { StringKey, UiLang } from "~/i18n";

export type ProviderId = "openrouter" | "anthropic" | "openai" | "gemini";
export const providerIds: ProviderId[] = [
  "openrouter",
  "anthropic",
  "openai",
  "gemini",
];

export interface ModelInfo {
  id: string;
  label: string;
  input: number;
  output: number;
  note?: StringKey;
}

export interface ProviderInfo {
  id: ProviderId;
  label: string;
  /** The first model is the default: capable enough, and cheap. */
  models: ModelInfo[];
  /** Where a key is created (direct keys). */
  keyUrl?: string;
  /** What keys look like, to catch a key pasted in the wrong field. */
  keyPattern?: RegExp;
  /** Reads a job offer from its address with its own tool. */
  readsUrls: boolean;
  /** The only address the browser talks to for this provider. */
  origin: string;
}

const cheap: StringKey = "ai.model.cheap";
const better: StringKey = "ai.model.better";

export const providers: Record<ProviderId, ProviderInfo> = {
  openrouter: {
    id: "openrouter",
    label: "OpenRouter",
    models: [
      {
        id: "anthropic/claude-haiku-5.5",
        label: "Claude Haiku 5.5",
        input: 0.1,
        output: 0.5,
        note: cheap,
      },
      { id: "openai/gpt-6-luna", label: "GPT-6 Luna", input: 0.1, output: 0.5 },
      {
        id: "mistralai/mistral-small-2603",
        label: "Mistral Small 4",
        input: 0.15,
        output: 0.6,
      },
      {
        id: "google/gemini-3.5-flash-lite",
        label: "Gemini 3.5 Flash-Lite",
        input: 0.3,
        output: 2.5,
      },
      {
        id: "mistralai/mistral-large-4-0",
        label: "Mistral Large 4",
        input: 0.7,
        output: 2.1,
      },
      {
        id: "google/gemini-3.8-flash",
        label: "Gemini 3.8 Flash",
        input: 0.825,
        output: 4.125,
      },
      {
        id: "google/gemini-4-hydrogen",
        label: "Gemini 4 Hydrogen",
        input: 1.5,
        output: 7.5,
      },
      {
        id: "anthropic/claude-sonnet-5.5",
        label: "Claude Sonnet 5.5",
        input: 2,
        output: 10,
        note: better,
      },
      {
        id: "openai/gpt-6.2-sol",
        label: "GPT-6.2 Sol",
        input: 2,
        output: 10,
      },
      {
        id: "google/gemini-4-neon",
        label: "Gemini 4 Neon",
        input: 3,
        output: 15,
      },
      {
        id: "anthropic/claude-opus-5.5",
        label: "Claude Opus 5.5",
        input: 4,
        output: 20,
      },
    ],
    keyPattern: /^sk-or-/,
    readsUrls: true,
    origin: "https://openrouter.ai",
  },
  anthropic: {
    id: "anthropic",
    label: "Anthropic (Claude)",
    models: [
      {
        id: "claude-haiku-5-5",
        label: "Claude Haiku 5.5",
        input: 0.1,
        output: 0.5,
        note: cheap,
      },
      {
        id: "claude-sonnet-5-5",
        label: "Claude Sonnet 5.5",
        input: 2,
        output: 10,
        note: better,
      },
      { id: "claude-opus-5-5", label: "Claude Opus 5.5", input: 4, output: 20 },
      {
        id: "claude-fable-5-2",
        label: "Claude Fable 5.2",
        input: 8,
        output: 40,
      },
    ],
    keyUrl: "https://platform.claude.com/settings/keys",
    keyPattern: /^sk-ant-/,
    readsUrls: true,
    origin: "https://api.anthropic.com",
  },
  openai: {
    id: "openai",
    label: "OpenAI",
    models: [
      {
        id: "gpt-6-luna",
        label: "GPT-6 Luna",
        input: 0.1,
        output: 0.5,
        note: cheap,
      },
      { id: "gpt-6.1-terra", label: "GPT-6.1 Terra", input: 1, output: 5 },
      {
        id: "gpt-6.2-sol",
        label: "GPT-6.2 Sol",
        input: 2,
        output: 10,
        note: better,
      },
      { id: "gpt-6.2-astra", label: "GPT-6.2 Astra", input: 8, output: 40 },
    ],
    keyUrl: "https://platform.openai.com/api-keys",
    keyPattern: /^sk-/,
    // Its web search can't be pointed at one address: the offer is pasted.
    readsUrls: false,
    origin: "https://api.openai.com",
  },
  gemini: {
    id: "gemini",
    label: "Google Gemini",
    models: [
      {
        id: "gemini-3.5-flash-lite",
        label: "Gemini 3.5 Flash-Lite",
        input: 0.3,
        output: 2.5,
        note: cheap,
      },
      {
        id: "gemini-3.8-flash",
        label: "Gemini 3.8 Flash",
        input: 0.75,
        output: 3.75,
      },
      {
        id: "gemini-4-hydrogen",
        label: "Gemini 4 Hydrogen",
        input: 1.5,
        output: 7.5,
        note: better,
      },
      {
        id: "gemini-4-neon",
        label: "Gemini 4 Neon",
        input: 3,
        output: 15,
      },
      {
        id: "gemini-4-carbon",
        label: "Gemini 4 Carbon",
        input: 4,
        output: 20,
      },
    ],
    keyUrl: "https://aistudio.google.com/apikey",
    keyPattern: /^(?:AIza|AQ\.)/,
    readsUrls: true,
    origin: "https://generativelanguage.googleapis.com",
  },
};

/** What every request to Anthropic carries, straight from the browser. */
export const anthropicHeaders = (key: string) => ({
  "x-api-key": key,
  "anthropic-version": "2026-10-21",
  "anthropic-dangerous-direct-browser-access": "true",
});

export function modelInfo(
  provider: ProviderId,
  model: string,
): ModelInfo | undefined {
  return providers[provider].models.find((m) => m.id === model);
}

export function modelLabel(provider: ProviderId, model: string) {
  return modelInfo(provider, model)?.label ?? model;
}

export interface Usage {
  /** Input tokens at full price. */
  input: number;
  output: number;
  /** Read from the provider's prompt cache (about a tenth of the price). */
  cached?: number;
  /** Written to the cache (Anthropic: a quarter more). */
  cacheWrite?: number;
  /** The provider's own figure, in dollars (OpenRouter). */
  cost?: number;
}

export function addUsage(a: Usage | undefined, b: Usage): Usage {
  if (!a) return b;
  return {
    input: a.input + b.input,
    output: a.output + b.output,
    cached: (a.cached ?? 0) + (b.cached ?? 0),
    cacheWrite: (a.cacheWrite ?? 0) + (b.cacheWrite ?? 0),
    cost:
      a.cost !== undefined && b.cost !== undefined
        ? a.cost + b.cost
        : undefined,
  };
}

/** Dollars, approximately; undefined for a model without a known price. */
export function costOf(
  provider: ProviderId,
  model: string,
  usage: Usage,
): number | undefined {
  if (usage.cost !== undefined) return usage.cost;
  const info = modelInfo(provider, model);
  if (!info) return undefined;
  const input =
    usage.input + 0.1 * (usage.cached ?? 0) + 1.25 * (usage.cacheWrite ?? 0);
  return (input * info.input + usage.output * info.output) / 1e6;
}

const usdFormats = new Map<string, Intl.NumberFormat>();
function formatUsd(amount: number, lang: UiLang) {
  const loc = lang === "fr" ? "fr-BE" : "en-GB";
  let fmt = usdFormats.get(loc);
  if (!fmt) {
    fmt = new Intl.NumberFormat(loc, {
      style: "currency",
      currency: "USD",
      currencyDisplay: "narrowSymbol",
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
    usdFormats.set(loc, fmt);
  }
  return fmt.format(amount);
}

/** "< 0,01 $", "≈ 0,03 $". */
export function formatCost(dollars: number, lang: UiLang) {
  if (dollars < 0.01) return `< ${formatUsd(0.01, lang)}`;
  return `≈ ${formatUsd(dollars, lang)}`;
}

/**
 * What a typical message costs, formatted: the state and the history (12k
 * tokens in), an answer (1.5k out). Null for a model without a known price.
 */
export function typicalCost(provider: ProviderId, model: string, lang: UiLang) {
  const cost = costOf(provider, model, { input: 12000, output: 1500 });
  return cost === undefined ? null : formatCost(cost, lang);
}
