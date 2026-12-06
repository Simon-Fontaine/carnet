/**
 * Bundled UI translation catalogs. English is the canonical source of keys
 * and synchronous fallback; other UI languages are lazy-loaded chunks
 * precached by the service worker for offline use.
 */
import type { UiLang } from "@carnet/core/text";
import en from "./en.json";
import type fr from "./fr.json";

export type RawMessages = typeof en;
export type MessageKey = keyof RawMessages;

export interface PluralMessage {
  zero?: string;
  one?: string;
  two?: string;
  few?: string;
  many?: string;
  other: string;
}

export type StringKey = {
  [K in MessageKey]: RawMessages[K] extends string ? K : never;
}[MessageKey];

export type PluralKey = {
  [K in MessageKey]: RawMessages[K] extends string ? never : K;
}[MessageKey];

export type Messages = {
  [K in MessageKey]: RawMessages[K] extends string ? string : PluralMessage;
};

// Compile-time check: every UI locale must match en.json's exact keys and shapes.
type ExactLocale<T extends Messages> = [
  Exclude<MessageKey, keyof T>,
  Exclude<keyof T, MessageKey>,
] extends [never, never]
  ? true
  : never;

const _verifyFr: ExactLocale<typeof fr> = true;
void _verifyFr;

export const fallbackMessages: Messages = en;

export const localeLoaders: Record<UiLang, () => Promise<Messages>> = {
  en: () => Promise.resolve(en),
  fr: () => import("./fr.json").then((m) => m.default),
};
