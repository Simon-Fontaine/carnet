/**
 * Centralized AI privacy firewall.
 *
 * Outbound requests to any AI provider NEVER carry the person's name, contact
 * details, photo, home city, private notes, event/activity places, attached
 * files, or an application's contact person. Everything is scrubbed here on
 * the way out into stable placeholders (`{{name}}`, `{{contact}}`, `{{city}}`,
 * `{{email}}`, `{{phone}}`, `{{website}}`), and restored strictly locally on
 * the way back (in drafted messages and letter proposals).
 */
import { type Lang, tr } from "@carnet/core/text";
import { countryOf, parsePhone } from "~/lib/phone";
import type { Application, LetterDoc, Store } from "~/lib/types";

const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Unicode-aware word-bounded regex so short names/cities (e.g. "Art", "Anne",
 * "Spa") never corrupt ordinary words ("article", "année", "espace").
 * Boundaries are only placed on sides that begin or end with a letter/digit.
 */
function boundedRegExp(raw: string): RegExp {
  const escaped = escapeRegExp(raw);
  const lead = /^[\p{L}\p{N}]/u.test(raw) ? "(?<![\\p{L}\\p{N}])" : "";
  const trail = /[\p{L}\p{N}]$/u.test(raw) ? "(?![\\p{L}\\p{N}])" : "";
  return new RegExp(`${lead}${escaped}${trail}`, "giu");
}

/**
 * A digit-bounded regex for a phone number, whatever its punctuation and
 * whichever way it is written: "+32 470…", "0032 470…", "+32 (0)470…" or
 * "0470…" all match a number stored as "+32 470 12 34 56", and the other
 * way round for one stored the national way (its country then unknown).
 */
function phonePattern(phone: string): RegExp | null {
  const digits = phone.replace(/\D/g, "");
  if (digits.length < 7) return null;
  const sep = "[\\s.\\-/()]*";
  const spread = (d: string) => d.split("").join(sep);
  const alternatives = [`\\+?${spread(digits)}`];
  const { country, national } = parsePhone(phone);
  if (national.length >= 7) {
    const dial = country ? countryOf(country)?.dial : undefined;
    const code = dial ? spread(dial) : "\\d{1,3}";
    const prefix = `(?:(?:\\+|00)${code}${sep}(?:0${sep})?|0${sep})?`;
    alternatives.unshift(`${prefix}${spread(national)}`);
  }
  return new RegExp(`(?<!\\d)(?:${alternatives.join("|")})(?!\\d)`, "g");
}

/** Extract the first e-mail address inside a contact string. */
export function emailIn(text: string): string {
  return text.match(/[\w.+-]+@[\w-]+(\.[\w-]+)+/)?.[0] ?? "";
}

const HONORIFIC_RE =
  /^(?:(?:mme|madame|mr|mrs|ms|m\.|monsieur|dr|mevr|mevrouw|mw|dhr|de\s+heer|herr|frau)\.?\s+)+/i;

/** Extract the human name portion of an application's contact field (if any). */
function contactNameOf(contact: string): string {
  const cleaned = contact
    .replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, "")
    .replace(/\+?\d[\d\s.\-/()]{6,}/g, "")
    .replace(/\([^)]*\)/g, " ")
    .replace(/[<>[\]·|,/–—]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return cleaned;
}

export interface Scrubber {
  scrub: (text: string) => string;
  scrubLetterField: (
    field: "recipient" | "greeting" | "place_and_date",
    value: string,
    doc: LetterDoc,
    application: Application | null,
  ) => string;
}

const GENERIC_EMAIL = /[\w.+-]+@[\w-]+(\.[\w-]+)+/g;
const GENERIC_PHONE = /(?<!\d)(?:\+|00)\d[\d\s.\-/()]{7,}\d(?!\d)/g;
const ATTN_LINE =
  /^((?:à\s+l['’]attention\s+de|a\s+l['’]attention\s+de|attn\.?|t\.a\.v\.?|z\.?\s*hd\.?|mr\.?|mrs\.?|ms\.?|m\.|mme|monsieur|madame|de\s+heer|mevrouw|herr|frau)\b[^\n]*)$/gim;

/**
 * Build a deterministic PII scrubber for a Store snapshot (and optional focused
 * application). Every outbound AI context part and read-tool response passes
 * through this scrubber.
 */
export function buildScrubber(
  store: Pick<Store, "profile" | "applications">,
  focused?: Application | null,
): Scrubber {
  const rules: [RegExp, string][] = [];
  const seen = new Set<string>();
  const addLiteral = (value: string | undefined, token: string, minLen = 3) => {
    const trimmed = value?.trim();
    if (!trimmed || trimmed.length < minLen) return;
    const key = `${trimmed.toLowerCase()}\0${token}`;
    if (seen.has(key)) return;
    seen.add(key);
    rules.push([boundedRegExp(trimmed), token]);
  };

  const { profile } = store;
  addLiteral(profile.name, "{{name}}", 3);
  addLiteral(profile.contact.email, "{{email}}", 5);
  if (profile.contact.phone) {
    const re = phonePattern(profile.contact.phone);
    if (re) rules.push([re, "{{phone}}"]);
  }
  if (profile.contact.website) {
    const host = profile.contact.website.replace(/^https?:\/\/(www\.)?/i, "");
    addLiteral(profile.contact.website, "{{website}}", 5);
    addLiteral(host, "{{website}}", 5);
  }
  for (const link of profile.contact.links ?? []) {
    const host = link.url.replace(/^https?:\/\/(www\.)?/i, "");
    addLiteral(link.url, "{{website}}", 6);
    addLiteral(host, "{{website}}", 6);
  }

  const addContact = (raw: string | undefined) => {
    const trimmed = raw?.trim();
    if (!trimmed) return;
    addLiteral(trimmed, "{{contact}}", 3);
    const mail = emailIn(trimmed);
    if (mail) addLiteral(mail, "{{contact}}", 5);
    const phone = phonePattern(trimmed);
    if (phone) rules.push([phone, "{{contact}}"]);
    const person = contactNameOf(trimmed);
    if (person.length >= 3) {
      addLiteral(person, "{{contact}}", 3);
      const bare = person.replace(HONORIFIC_RE, "").trim();
      if (bare.length >= 3 && bare !== person)
        addLiteral(bare, "{{contact}}", 3);
    }
  };

  if (focused?.contact) addContact(focused.contact);
  for (const app of store.applications) {
    if (app.contact) addContact(app.contact);
  }

  // Sort longer literal patterns first so full names/URLs match before substrings.
  rules.sort((a, b) => b[0].source.length - a[0].source.length);

  const scrub = (text: string): string => {
    if (!text) return text;
    let out = text;
    for (const [re, token] of rules) out = out.replace(re, token);
    return out;
  };

  const scrubLetterField: Scrubber["scrubLetterField"] = (
    field,
    value,
    doc,
    application,
  ) => {
    if (!value) return value;
    let out = scrub(value);

    if (field === "place_and_date") {
      const place = doc.place.trim();
      if (place) {
        out = out.replace(boundedRegExp(place), "{{city}}");
      }
      const homeCity = tr(profile.contact.location?.city, doc.lang).trim();
      if (homeCity && homeCity.length >= 3) {
        out = out.replace(boundedRegExp(homeCity), "{{city}}");
      }
      return out;
    }

    if (field === "recipient") {
      // Never send personal contact lines, e-mails or phone numbers in a letter header.
      out = out
        .replace(GENERIC_EMAIL, "{{contact}}")
        .replace(GENERIC_PHONE, "{{contact}}")
        .replace(ATTN_LINE, "{{contact}}");
      return out;
    }

    if (field === "greeting") {
      if (application?.contact) {
        const person = contactNameOf(application.contact)
          .replace(HONORIFIC_RE, "")
          .trim();
        for (const part of person.split(/\s+/)) {
          if (part.length >= 3) {
            out = out.replace(boundedRegExp(part), "{{contact}}");
          }
        }
        // Collapse repeated "{{contact}} {{contact}}" into one token.
        out = out.replace(/(?:\{\{contact\}\}\s*){2,}/g, "{{contact}} ");
      }
      return out.trim();
    }

    return out;
  };

  return { scrub, scrubLetterField };
}

/**
 * Restore local-only placeholders (`{{name}}`, `{{contact}}`, `{{city}}`, …)
 * strictly inside the browser before displaying a drafted message or applying
 * a letter proposal.
 */
export function restorePlaceholders(
  text: string,
  store: Pick<Store, "profile">,
  application?: Application | null,
  lang?: Lang,
): string {
  if (!text?.includes("{{")) return text;
  const { profile } = store;
  const city = tr(profile.contact.location?.city, lang ?? "fr").trim();
  const contact = application?.contact
    ? contactNameOf(application.contact) || application.contact.trim()
    : "";
  const name = profile.name.trim();
  const email = profile.contact.email?.trim() ?? "";
  const phone = profile.contact.phone?.trim() ?? "";
  const website = profile.contact.website?.trim() ?? "";

  let out = text;
  if (name) out = out.replace(/\{\{\s*name\s*\}\}/gi, () => name);
  if (email) out = out.replace(/\{\{\s*email\s*\}\}/gi, () => email);
  if (phone) out = out.replace(/\{\{\s*phone\s*\}\}/gi, () => phone);
  if (website) out = out.replace(/\{\{\s*website\s*\}\}/gi, () => website);
  if (city) out = out.replace(/\{\{\s*city\s*\}\}/gi, () => city);
  if (contact) out = out.replace(/\{\{\s*contact\s*\}\}/gi, () => contact);
  return out;
}

export interface StrippedCvContact {
  email?: string;
  phone?: string;
  website?: string;
}

const DATE_RANGE_RE =
  /^(?:(?:0?[1-9]|1[0-2])[/. -])?(19|20)\d{2}\s*[-–—/]\s*(?:(?:0?[1-9]|1[0-2])[/. -])?(19|20)\d{2}$/;
const ISO_RANGE_RE =
  /^(19|20)\d{2}[-/.](0?[1-9]|1[0-2])\s*[-–—]\s*(19|20)\d{2}[-/.](0?[1-9]|1[0-2])$/;

/**
 * Local helper for CV import: removes e-mail addresses and phone numbers from
 * raw pasted CV text before sending it to an AI provider, returning the
 * extracted values so they can be re-attached locally to the imported profile.
 */
export function stripCvContact(raw: string): {
  cleaned: string;
  extracted: StrippedCvContact;
  removedCount: number;
} {
  let removedCount = 0;
  const extracted: StrippedCvContact = {};
  const cleaned = raw
    .replace(GENERIC_EMAIL, (match) => {
      if (!extracted.email) extracted.email = match;
      removedCount++;
      return "[email]";
    })
    .replace(
      /(?<!\d)(?:(?:\+|00)\d{1,3}[ \t.\-/()]*)?(?:\(?\d{2,4}\)?[ \t.\-/()]*){2,4}\d{2,4}(?!\d)/g,
      (match) => {
        const trimmed = match.trim();
        const digits = trimmed.replace(/\D/g, "");
        // Ignore short numbers and years/date ranges (e.g. 2021-2024, 09/2021 - 08/2024).
        if (
          digits.length < 8 ||
          digits.length > 15 ||
          DATE_RANGE_RE.test(trimmed) ||
          ISO_RANGE_RE.test(trimmed)
        )
          return match;
        if (!extracted.phone) extracted.phone = trimmed;
        removedCount++;
        return "[phone]";
      },
    );
  return { cleaned, extracted, removedCount };
}
