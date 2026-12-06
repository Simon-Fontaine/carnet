/**
 * What the assistant is told: the document (every text with its key, what is
 * shown and what the profile could add), the profile for letters, the
 * application and its offer, and how many pages it takes.
 *
 * Never sent: contact details (e-mail, phone, address), the photo, the
 * person's name, the application's private notes and contact person.
 */
import {
  bulletKey,
  includedBullets,
  includedEntries,
  normalizeSections,
  SUMMARY,
} from "@carnet/core/cv";
import { formatPeriod, formatPlace, letterDate } from "@carnet/core/format";
import { labelsFor } from "@carnet/core/labels";
import {
  type Entry,
  type Profile,
  type ProfileText,
  profileLanguages,
} from "@carnet/core/profile";
import { type Lang, tr } from "@carnet/core/text";
import { MM, type Pagination } from "~/lib/paginate";
import type { Application, CvDoc, Doc, LetterDoc } from "~/lib/types";

/** A text across the profile's active languages when they differ, else once. */
type Wording = { key: string; text?: string } & Record<
  string,
  string | undefined
>;

function wording(
  key: string,
  langs: readonly Lang[],
  value: (lang: Lang) => string,
): Wording | null {
  const entries = langs
    .map((l) => [l, value(l)] as const)
    .filter(([, v]) => Boolean(v));
  if (!entries.length) return null;
  const unique = new Set(entries.map(([, v]) => v));
  if (unique.size === 1) return { key, text: entries[0][1] };
  const out: Wording = { key };
  for (const [l, v] of entries) out[l] = v;
  return out;
}

function override(doc: CvDoc, key: string, lang: Lang, base: string) {
  const own = doc.text[key]?.[lang];
  return own ?? base;
}

/** "Java, Spring; Docker": the items of a skill group as printed. */
function joinItems(items: ProfileText[], lang: Lang) {
  const values = items.map((item) => tr(item, lang));
  const compound = values.some((v) => /[,–]/.test(v));
  return values.join(compound ? labelsFor(lang).listSeparator : ", ");
}

export function cvState(doc: CvDoc, profile: Profile) {
  const activeLangs = [
    ...new Set([doc.lang, ...profileLanguages(profile, doc.lang)]),
  ];
  const text = (key: string, base: (lang: Lang) => string) =>
    wording(key, activeLangs, (lang) => override(doc, key, lang, base(lang)));
  const sections = normalizeSections(doc.sections, profile).map((cvSection) => {
    const sid = cvSection.id;
    if (sid === SUMMARY)
      return {
        id: sid,
        shown: cvSection.on,
        title: text(`title:${sid}`, (lang) => labelsFor(lang).summary),
        content: text(SUMMARY, (lang) => tr(profile.summary, lang)),
      };
    const section = profile.sections.find((s) => s.id === sid);
    if (!section) return null;
    const base = {
      id: sid,
      kind: section.kind,
      shown: cvSection.on,
      title: text(`title:${sid}`, (lang) => tr(section.title, lang)),
    };
    if (section.kind === "text")
      return {
        ...base,
        content: text(`${sid}:text`, (lang) => tr(section.text, lang)),
      };

    const included = includedEntries(cvSection, profile);
    const ids =
      section.kind === "entries"
        ? section.entries.map((e) => e.id)
        : section.groups.map((g) => g.id);
    const order = [
      ...included.map((e) => e.id),
      ...ids.filter((id) => !included.some((e) => e.id === id)),
    ];

    if (section.kind === "skills")
      return {
        ...base,
        groups: order.map((id) => {
          const group = section.groups.find((g) => g.id === id);
          return {
            key: `${sid}:${id}`,
            shown: included.some((e) => e.id === id),
            name: text(`${sid}:${id}:name`, (lang) => tr(group?.name, lang)),
            items: text(`${sid}:${id}:items`, (lang) =>
              joinItems(group?.items ?? [], lang),
            ),
          };
        }),
      };

    return {
      ...base,
      entries: order.map((id) => {
        const entry = section.entries.find((e) => e.id === id) as Entry;
        const cvEntry = included.find((e) => e.id === id);
        const key = (name: string) => `${sid}:${id}:${name}`;
        const shownBullets = cvEntry
          ? includedBullets(doc, sid, cvEntry, profile)
          : [];
        const bullets = [
          ...shownBullets,
          ...(entry.highlights ?? [])
            .map((h) => h.id)
            .filter((b) => !shownBullets.includes(b)),
        ];
        return {
          key: `${sid}:${id}`,
          shown: Boolean(cvEntry),
          dates: entry.period
            ? formatPeriod(entry.period, doc.lang, labelsFor(doc.lang).present)
            : undefined,
          place: formatPlace(entry.location, doc.lang) || undefined,
          hidden_lines: cvEntry?.hide?.length ? cvEntry.hide : undefined,
          title: text(key("title"), (lang) => tr(entry.title, lang)),
          subtitle: text(key("subtitle"), (lang) => tr(entry.subtitle, lang)),
          note: text(key("note"), (lang) => tr(entry.note, lang)),
          summary: text(key("summary"), (lang) => tr(entry.summary, lang)),
          tags: text(key("tags"), () => entry.tags?.join(", ") ?? ""),
          bullets: bullets.map((b) => ({
            ...text(bulletKey(sid, id, b), (lang) =>
              tr(entry.highlights?.find((h) => h.id === b)?.text, lang),
            ),
            shown: shownBullets.includes(b),
          })),
        };
      }),
    };
  });
  return {
    document: "cv",
    title: doc.title,
    lang: doc.lang,
    headline: text("headline", (lang) => tr(profile.headline, lang)),
    sections: sections.filter(Boolean),
  };
}

export function letterState(doc: LetterDoc, profile: Profile) {
  const field = (key: string, value: string) => ({ key, text: value });
  return {
    document: "letter",
    title: doc.title,
    lang: doc.lang,
    headline: field(
      "headline",
      doc.headline[doc.lang] ?? tr(profile.headline, doc.lang),
    ),
    recipient: field("recipient", doc.recipient),
    place_and_date: doc.date
      ? labelsFor(doc.lang).placeDate(doc.place, letterDate(doc.date, doc.lang))
      : doc.place,
    subject: field("subject", doc.subject),
    greeting: field("greeting", doc.greeting),
    paragraphs: doc.paragraphs.map((p) => field(`p:${p.id}`, p.text)),
    closing: field("closing", doc.closing),
  };
}

/** The profile as text, in one language (letters draw on it). */
export function profileDigest(profile: Profile, lang: Lang): string {
  const lines: string[] = [];
  const say = (label: string, value: string) =>
    value && lines.push(`${label}: ${value}`);
  say("Headline", tr(profile.headline, lang));
  say("Summary", tr(profile.summary, lang));
  for (const section of profile.sections) {
    lines.push("", `## ${tr(section.title, lang)}`);
    if (section.kind === "text") lines.push(tr(section.text, lang));
    else if (section.kind === "skills")
      for (const g of section.groups)
        lines.push(`- ${tr(g.name, lang)}: ${joinItems(g.items, lang)}`);
    else
      for (const e of section.entries) {
        const facts = [
          e.period ? formatPeriod(e.period, lang, labelsFor(lang).present) : "",
          formatPlace(e.location, lang),
        ].filter(Boolean);
        const head = [tr(e.title, lang), tr(e.subtitle, lang)]
          .filter(Boolean)
          .join(" — ");
        lines.push(
          `- ${head}${tr(e.note, lang) ? ` (${tr(e.note, lang)})` : ""}${facts.length ? ` [${facts.join(", ")}]` : ""}`,
        );
        if (tr(e.summary, lang)) lines.push(`  ${tr(e.summary, lang)}`);
        if (e.tags?.length) lines.push(`  Tools: ${e.tags.join(", ")}`);
        for (const h of e.highlights ?? [])
          lines.push(`  • ${tr(h.text, lang)}`);
      }
  }
  return lines.join("\n").trim();
}

const kinds = {
  offer: "answers a job offer",
  spontaneous: "spontaneous application (no offer)",
  agency: "through an agency",
};

export function applicationState(application: Application | null): string {
  if (!application) return "No application is linked to this document.";
  const lines = [
    `Organisation: ${application.company}`,
    application.position && `Position: ${application.position}`,
    application.location && `Location: ${application.location}`,
    `Kind: ${kinds[application.kind]}`,
    application.description &&
      `The person's own description of the job: ${application.description}`,
  ];
  const offer = application.offer;
  if (offer) {
    lines.push(
      "Offer summary (confirmed by the person):",
      `- Missions: ${offer.missions.join("; ") || "—"}`,
      `- Requirements: ${offer.requirements.join("; ") || "—"}`,
      `- Keywords: ${offer.keywords.join(", ") || "—"}`,
      offer.contract && `- Contract: ${offer.contract}`,
      offer.language && `- Language of the offer: ${offer.language}`,
    );
  } else if (application.offerUrl) {
    lines.push(
      `Offer address: ${application.offerUrl} (not read yet: Carnet can read it, or the person can paste it).`,
    );
  } else if (application.kind === "offer") {
    lines.push("The offer itself is not available.");
  }
  return lines.filter(Boolean).join("\n");
}

const cm = (px: number) => (Math.abs(px) / MM / 10).toFixed(1);

export function pageState({ pages, left, over }: Pagination): string {
  const room =
    pages === 1
      ? `It fits on one A4 page, with ${cm(left)} cm left at the bottom.`
      : `It takes ${pages} A4 pages, with ${cm(left)} cm left at the bottom of the last one.`;
  return over
    ? `${room} One block is longer than a whole page and would be cut: shorten it.`
    : room;
}

/** One part of what Carnet tells the assistant with a message. */
export interface ContextPart {
  /** Its key among the fingerprints of what was sent. */
  name: string;
  heading: string;
  /** Nothing to say: left out. */
  value?: string;
  /** Sent each time, not only when it changed (the person's decisions). */
  always?: boolean;
}

/** The context sent with one message about a document. */
export function contextParts(
  doc: Doc,
  profile: Profile,
  application: Application | null,
  pagination: Pagination,
): ContextPart[] {
  return [
    {
      name: "document",
      heading: "Document (current state)",
      value: JSON.stringify(
        doc.kind === "cv" ? cvState(doc, profile) : letterState(doc, profile),
      ),
    },
    {
      name: "profile",
      heading: "Profile of the person (read-only)",
      value:
        doc.kind === "letter" ? profileDigest(profile, doc.lang) : undefined,
    },
    {
      name: "application",
      heading: "Application",
      value: applicationState(application),
    },
    { name: "pages", heading: "Pages", value: pageState(pagination) },
  ];
}

/** A short fingerprint, to tell whether a part changed since it was last sent. */
export function fingerprint(value: string) {
  let hash = 0x811c9dc5;
  for (let i = 0; i < value.length; i++) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(36) + value.length.toString(36);
}

/**
 * The context block before the person's message: only the parts that changed
 * since they were last sent (`sent` holds their fingerprints).
 */
export function contextBlock(
  parts: ContextPart[],
  sent: Record<string, string>,
) {
  const next = { ...sent };
  const blocks: string[] = [];
  for (const { name, heading, value, always } of parts) {
    if (!value) continue;
    const print = fingerprint(value);
    if (!always && sent[name] === print) continue;
    next[name] = print;
    blocks.push(`[${heading}]\n${value}`);
  }
  const text = blocks.length
    ? `<carnet_state>\nSent by Carnet, not written by the person. Only what changed since the previous message.\n\n${blocks.join("\n\n")}\n</carnet_state>`
    : "";
  return { text, sent: next };
}
