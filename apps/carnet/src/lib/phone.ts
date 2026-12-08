/**
 * Phone numbers: country calling codes, parsing what people type or paste,
 * and one readable international form ("+32 470 12 34 56") to store. The
 * profile keeps a single string, so a number saved before this module still
 * loads, and is only rewritten once edited.
 */
import type { UiLang } from "@carnet/core/text";
import { uiLang } from "~/i18n";

export interface Country {
  /** ISO 3166-1 alpha-2, upper case. */
  iso: string;
  /** Calling code, digits only. */
  dial: string;
  /** Dialled before a national number at home and dropped abroad (0 in BE, FR). */
  trunk?: string;
}

// ISO code and calling code, by ITU zone. Countries sharing a code list the
// one a bare "+code" means first (US for +1, GB for +44…).
const CODES =
  "US1 CA1 AG1 AI1 AS1 BB1 BM1 BS1 DM1 DO1 GD1 GU1 JM1 KN1 KY1 LC1 MP1 MS1 PR1 SX1 TC1 TT1 VC1 VG1 VI1 " +
  "RU7 KZ7 EG20 ZA27 GR30 NL31 BE32 FR33 ES34 HU36 IT39 VA39 RO40 CH41 AT43 GB44 GG44 IM44 JE44 DK45 SE46 NO47 SJ47 PL48 DE49 " +
  "PE51 MX52 CU53 AR54 BR55 CL56 CO57 VE58 MY60 AU61 CC61 CX61 ID62 PH63 NZ64 SG65 TH66 JP81 KR82 VN84 CN86 " +
  "TR90 IN91 PK92 AF93 LK94 MM95 IR98 " +
  "SS211 MA212 EH212 DZ213 TN216 LY218 GM220 SN221 MR222 ML223 GN224 CI225 BF226 NE227 TG228 BJ229 MU230 LR231 SL232 GH233 NG234 " +
  "TD235 CF236 CM237 CV238 ST239 GQ240 GA241 CG242 CD243 AO244 GW245 IO246 SC248 SD249 RW250 ET251 SO252 DJ253 KE254 TZ255 UG256 " +
  "BI257 MZ258 ZM260 MG261 RE262 YT262 ZW263 NA264 MW265 LS266 BW267 SZ268 KM269 SH290 ER291 AW297 FO298 GL299 " +
  "GI350 PT351 LU352 IE353 IS354 AL355 MT356 CY357 FI358 AX358 BG359 LT370 LV371 EE372 MD373 AM374 BY375 AD376 MC377 SM378 " +
  "UA380 RS381 ME382 XK383 HR385 SI386 BA387 MK389 CZ420 SK421 LI423 " +
  "FK500 BZ501 GT502 SV503 HN504 NI505 CR506 PA507 PM508 HT509 GP590 BL590 MF590 BO591 GY592 EC593 GF594 PY595 MQ596 SR597 UY598 CW599 BQ599 " +
  "TL670 NF672 BN673 NR674 PG675 TO676 SB677 VU678 FJ679 PW680 WF681 CK682 NU683 WS685 KI686 NC687 TV688 PF689 TK690 FM691 MH692 " +
  "KP850 HK852 MO853 KH855 LA856 BD880 TW886 " +
  "MV960 LB961 JO962 SY963 IQ964 KW965 SA966 YE967 OM968 PS970 AE971 IL972 BH973 QA974 BT975 MN976 NP977 " +
  "TJ992 TM993 AZ994 GE995 KG996 UZ998";

// National numbers dialled with a 0 in front at home.
const TRUNK_ZERO = new Set(
  (
    "AE AF AL AM AR AT AU AZ BA BD BE BG BR CH CN DE DZ EG ET FI FR GB GE GF GG GH GP ID IE IL IM IN IQ IR JE JO JP " +
    "KE KG KH KR LB LK MA MD ME MK MM MQ MY NG NL NP NZ PE PH PK PS RE RO RS SA SD SE SI SK SY TH TR TW TZ UA UG VN YE YT ZA ZM ZW"
  ).split(" "),
);
const TRUNK_OTHER: Record<string, string> = {
  RU: "8",
  KZ: "8",
  BY: "8",
  HU: "06",
};

export const COUNTRIES: readonly Country[] = CODES.split(" ").map((code) => {
  const iso = code.slice(0, 2);
  const dial = code.slice(2);
  const trunk = TRUNK_ZERO.has(iso)
    ? "0"
    : dial === "1"
      ? "1"
      : TRUNK_OTHER[iso];
  return trunk ? { iso, dial, trunk } : { iso, dial };
});

const byIso = new Map(COUNTRIES.map((c) => [c.iso, c]));

/** The countries a picker offers first: Carnet's own and its neighbours. */
export const SUGGESTED = [
  "BE",
  "FR",
  "NL",
  "LU",
  "DE",
  "GB",
  "CH",
  "ES",
  "IT",
  "PT",
  "US",
  "CA",
];

export const countryOf = (iso: string): Country | undefined =>
  byIso.get(iso.toUpperCase());

/** No region among the browser's languages: Carnet's home in French, the UK in English. */
const uiFallback: Record<UiLang, string> = { fr: "BE", en: "GB" };

/**
 * The country a new number starts in: the first region the browser's
 * languages name ("fr-BE" → BE, "en-US" → US), else one for the
 * interface's language. A bare "fr" or "en" names no country, so it isn't
 * guessed (France, the United States).
 */
export function countryFromLanguages(
  langs: readonly string[],
  ui: UiLang,
): string {
  for (const tag of langs) {
    try {
      const region = new Intl.Locale(tag).region;
      if (region && byIso.has(region)) return region;
    } catch {
      // A malformed tag says nothing about the country.
    }
  }
  return uiFallback[ui];
}

/** The visitor's country, from this browser's languages. */
export function defaultCountry(ui: UiLang = uiLang()): string {
  const langs =
    typeof navigator === "undefined"
      ? []
      : (navigator.languages ?? [navigator.language]);
  return countryFromLanguages(langs, ui);
}

/** Whether the text starts with an international prefix: "+" or "00". */
export const isInternational = (text: string): boolean =>
  /^\s*(\+|00)/.test(text);

const digitsOf = (text: string) => text.replace(/\D/g, "");

// Countries sharing a calling code, told apart by how their national numbers
// start: area codes for +1, the Channel Islands' and Isle of Man's ranges for
// +44… The first country of a code takes every other number.
const LEADING: Record<string, readonly string[]> = Object.fromEntries(
  Object.entries({
    CA:
      "204 226 236 249 250 257 263 289 306 343 354 365 367 368 382 403 416 418 428 431 437 438 450 460 468 474 " +
      "506 514 519 548 579 581 584 587 600 604 613 622 639 647 672 683 705 709 742 753 778 780 782 807 819 825 " +
      "867 873 879 902 905 942",
    AG: "268",
    AI: "264",
    AS: "684",
    BB: "246",
    BM: "441",
    BS: "242",
    DM: "767",
    DO: "809 829 849",
    GD: "473",
    GU: "671",
    JM: "876 658",
    KN: "869",
    KY: "345",
    LC: "758",
    MP: "670",
    MS: "664",
    PR: "787 939",
    SX: "721",
    TC: "649",
    TT: "868",
    VC: "784",
    VG: "284",
    VI: "340",
    KZ: "6 7",
    GG: "1481 7781 7839 79111 79117",
    JE: "1534 7509 7797 7829 7937 77003 77007 77008",
    IM: "1624 7524 7624 7924 74576",
    YT: "269 639",
    AX: "18",
    VA: "06698",
    SJ: "79",
    CC: "89162",
    CX: "89164",
    BQ: "318 416 7",
  }).map(([iso, starts]) => [iso, starts.split(" ")]),
);

/** The calling code at the start of `digits`: codes are prefix free, so at most one. */
function dialAt(digits: string): string | undefined {
  for (const length of [1, 2, 3]) {
    const dial = digits.slice(0, length);
    if (byDial.has(dial)) return dial;
  }
  return undefined;
}

const byDial = new Map<string, Country[]>();
for (const c of COUNTRIES)
  byDial.set(c.dial, [...(byDial.get(c.dial) ?? []), c]);

/**
 * Among the countries sharing `dial`, the one a national number belongs to.
 * `prefer` (the field's current choice) holds while the leading digits are
 * still being typed, or when nothing tells the countries apart.
 */
function resolve(dial: string, national: string, prefer?: string): Country {
  const sharing = byDial.get(dial) ?? [];
  const listed = sharing.find((c) =>
    LEADING[c.iso]?.some((start) => national.startsWith(start)),
  );
  if (listed) return listed;
  const preferred = sharing.find((c) => c.iso === prefer);
  const pending = sharing.some((c) =>
    LEADING[c.iso]?.some(
      (start) => start.length > national.length && start.startsWith(national),
    ),
  );
  if (preferred && (pending || !LEADING[preferred.iso])) return preferred;
  return sharing.find((c) => !LEADING[c.iso]) ?? (sharing[0] as Country);
}

/** The country a national number belongs to, from the one chosen: CA for "416…" under US. */
export function countryForNumber(iso: string, national: string): string {
  const dial = byIso.get(iso)?.dial;
  return dial ? resolve(dial, digitsOf(national), iso).iso : iso;
}

export interface ParsedPhone {
  /** Unknown when the text has no recognised code and no fallback was given. */
  country?: string;
  /** The national significant number: digits, without trunk prefix. */
  national: string;
  /** The country came from a calling code in the text itself. */
  detected?: boolean;
}

/**
 * Reads a phone number as typed, pasted or stored. "+33 6 12…", "0033 6…"
 * and "+32 (0)470…" carry their country; anything else belongs to
 * `fallback`, whose trunk prefix ("0470…") is dropped.
 */
export function parsePhone(text: string, fallback?: string): ParsedPhone {
  const digits = digitsOf(text);
  if (isInternational(text)) {
    const rest = text.trim().startsWith("+") ? digits : digits.slice(2);
    const dial = dialAt(rest);
    if (dial) {
      let national = rest.slice(dial.length);
      // "+32 (0)470…": the trunk prefix written after the code (countries
      // sharing a code share it too).
      const trunk = byDial.get(dial)?.[0]?.trunk;
      if (trunk && national.startsWith(trunk))
        national = national.slice(trunk.length);
      const country = resolve(dial, national, fallback);
      return { country: country.iso, national, detected: true };
    }
    return { country: fallback, national: rest };
  }
  const trunk = fallback ? byIso.get(fallback)?.trunk : "0";
  const national =
    trunk && digits.startsWith(trunk) ? digits.slice(trunk.length) : digits;
  return { country: fallback, national };
}

/** Group sizes for a national number; the rest of the digits makes one last group. */
function groupsFor(country: Country, n: string): number[] {
  const len = n.length;
  switch (country.dial) {
    case "1":
      return len === 10 ? [3, 3, 4] : [];
    case "32":
      if (len === 9) return [3, 2, 2, 2];
      if (len === 8) return /^[2349]/.test(n) ? [1, 3, 2, 2] : [2, 2, 2, 2];
      break;
    case "33":
    case "262":
    case "590":
    case "594":
    case "596":
      if (len === 9) return [1, 2, 2, 2, 2];
      break;
    case "31":
      if (len === 9) return n.startsWith("6") ? [1, 8] : [2, 3, 4];
      break;
    case "41":
    case "423":
      if (len === 9) return [2, 3, 2, 2];
      break;
    case "34":
      if (len === 9) return [3, 2, 2, 2];
      break;
    case "351":
    case "48":
      if (len === 9) return [3, 3, 3];
      break;
    case "44":
      if (len === 10) return n.startsWith("2") ? [2, 4, 4] : [4, 6];
      break;
    case "49":
      if (/^1[5-7]/.test(n)) return [3];
      break;
    case "352":
      if (len === 9) return [3, 3, 3];
      if (len === 6) return [2, 2, 2];
      break;
  }
  // Elsewhere: pairs, led by three digits when the count is odd.
  if (len <= 4) return [];
  return len % 2
    ? [3, ...Array((len - 3) / 2).fill(2)]
    : Array(len / 2).fill(2);
}

/** "470123456" in Belgium → "470 12 34 56". */
export function formatNational(iso: string, national: string): string {
  const country = byIso.get(iso);
  const digits = digitsOf(national);
  if (!country) return digits;
  const parts: string[] = [];
  let at = 0;
  for (const size of groupsFor(country, digits)) {
    if (at >= digits.length) break;
    parts.push(digits.slice(at, at + size));
    at += size;
  }
  if (at < digits.length) parts.push(digits.slice(at));
  return parts.join(" ");
}

/** A phone field's country and national text for a stored value. */
export function readPhone(value: string, fallback: string) {
  const { country = fallback, national } = parsePhone(value, fallback);
  return { country, text: formatNational(country, national) };
}

/**
 * A phone field's country and text once left: the number typed, grouped.
 * An unfinished code ("+3", "00") saved nothing: the saved number again.
 */
export function settlePhone(text: string, country: string, saved: string) {
  if (isInternational(text)) return readPhone(saved, country);
  const { national } = parsePhone(text, country);
  return { country, text: formatNational(country, national) };
}

/** The stored form: "+32 470 12 34 56"; empty without a number. */
export function formatPhone(iso: string, national: string): string {
  const country = byIso.get(iso);
  const digits = digitsOf(national);
  if (!digits) return "";
  if (!country) return digits;
  return `+${country.dial} ${formatNational(iso, digits)}`;
}

/** Any phone text in the stored form; text without digits comes back trimmed. */
export function normalizePhone(
  text: string,
  fallback = defaultCountry(),
): string {
  const { country, national } = parsePhone(text, fallback);
  if (!national) return text.trim();
  return formatPhone(country ?? fallback, national);
}
