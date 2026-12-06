/**
 * What the unified assistant is told about Carnet: a lean workspace snapshot
 * (today's date, progress, focused page/entity, compact indexes of open
 * applications and documents) plus, inside the editor, the open document,
 * linked application and page fit.
 *
 * Full details of any other application, document, profile section or activity
 * are pulled on demand via read tools (`tools.ts`). Every outbound text passes
 * through the centralized privacy firewall (`privacy.ts`): NEVER sent are the
 * person's name, contact details, photo, home city, private notes, contact
 * persons, event/activity places, or attached files.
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
import { type Lang, langName, tr } from "@carnet/core/text";
import { addDays, sortKey, startOf, today } from "~/lib/dates";
import {
  attention,
  daysWithoutAnswer,
  lastNews,
  shownStatus,
} from "~/lib/insights";
import { MM, type Pagination } from "~/lib/paginate";
import {
  type Application,
  answerKinds,
  type CvDoc,
  type Doc,
  type LetterDoc,
  openStatuses,
  type Store,
} from "~/lib/types";
import {
  activityLabel,
  channelLabel,
  eventInfo,
  eventLabel,
  kindLabel,
  statusLabel,
} from "~/lib/vocab";
import { buildScrubber, type Scrubber } from "./privacy";

/** A text across the profile's active languages when they differ, else once. */
type Wording = { key: string; text?: string } & Record<
  string,
  string | undefined
>;

function wording(
  key: string,
  langs: readonly Lang[],
  value: (lang: Lang) => string,
  scrub: (s: string) => string,
): Wording | null {
  const entries = langs
    .map((l) => [l, scrub(value(l))] as const)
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

export function cvState(doc: CvDoc, profile: Profile, scrubber: Scrubber) {
  const activeLangs = [
    ...new Set([doc.lang, ...profileLanguages(profile, doc.lang)]),
  ];
  const text = (key: string, base: (lang: Lang) => string) =>
    wording(
      key,
      activeLangs,
      (lang) => override(doc, key, lang, base(lang)),
      scrubber.scrub,
    );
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
    id: doc.id,
    document: "cv",
    title: scrubber.scrub(doc.title),
    lang: doc.lang,
    headline: text("headline", (lang) => tr(profile.headline, lang)),
    sections: sections.filter(Boolean),
  };
}

export function letterState(
  doc: LetterDoc,
  profile: Profile,
  application: Application | null,
  scrubber: Scrubber,
) {
  const field = (key: string, value: string) => ({ key, text: value });
  const rawPlaceDate = doc.date
    ? labelsFor(doc.lang).placeDate(doc.place, letterDate(doc.date, doc.lang))
    : doc.place;
  return {
    id: doc.id,
    document: "letter",
    title: scrubber.scrub(doc.title),
    lang: doc.lang,
    headline: field(
      "headline",
      scrubber.scrub(doc.headline[doc.lang] ?? tr(profile.headline, doc.lang)),
    ),
    recipient: field(
      "recipient",
      scrubber.scrubLetterField("recipient", doc.recipient, doc, application),
    ),
    place_and_date: scrubber.scrubLetterField(
      "place_and_date",
      rawPlaceDate,
      doc,
      application,
    ),
    subject: field("subject", scrubber.scrub(doc.subject)),
    greeting: field(
      "greeting",
      scrubber.scrubLetterField("greeting", doc.greeting, doc, application),
    ),
    paragraphs: doc.paragraphs.map((p) =>
      field(`p:${p.id}`, scrubber.scrub(p.text)),
    ),
    closing: field("closing", scrubber.scrub(doc.closing)),
  };
}

/** The profile as plain text, in one language (letters draw on it). */
export function profileDigest(
  profile: Profile,
  lang: Lang,
  scrubber: Scrubber,
): string {
  const lines: string[] = [];
  const say = (label: string, value: string) =>
    value && lines.push(`${label}: ${scrubber.scrub(value)}`);
  say("Headline", tr(profile.headline, lang));
  say("Summary", tr(profile.summary, lang));
  for (const section of profile.sections) {
    lines.push("", `## ${scrubber.scrub(tr(section.title, lang))}`);
    if (section.kind === "text")
      lines.push(scrubber.scrub(tr(section.text, lang)));
    else if (section.kind === "skills")
      for (const g of section.groups)
        lines.push(
          `- ${scrubber.scrub(tr(g.name, lang))}: ${scrubber.scrub(joinItems(g.items, lang))}`,
        );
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
          scrubber.scrub(
            `- ${head}${tr(e.note, lang) ? ` (${tr(e.note, lang)})` : ""}${facts.length ? ` [${facts.join(", ")}]` : ""}`,
          ),
        );
        if (tr(e.summary, lang))
          lines.push(`  ${scrubber.scrub(tr(e.summary, lang))}`);
        if (e.tags?.length)
          lines.push(`  Tools: ${scrubber.scrub(e.tags.join(", "))}`);
        for (const h of e.highlights ?? [])
          lines.push(`  • ${scrubber.scrub(tr(h.text, lang))}`);
      }
  }
  return lines.join("\n").trim();
}

/** Sanitized structured profile with stable IDs for `get_profile` and profile edits. */
export function profileStructured(
  profile: Profile,
  scrubber: Scrubber,
  sectionId?: string,
) {
  const langs = profileLanguages(profile);
  const pack = (value: ProfileText | undefined) => {
    if (value === undefined) return undefined;
    if (typeof value === "string") return scrubber.scrub(value);
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(value)) {
      if (v) out[k] = scrubber.scrub(v);
    }
    return Object.keys(out).length ? out : undefined;
  };
  const sections = profile.sections
    .filter((s) => !sectionId || s.id === sectionId)
    .map((s) => {
      if (s.kind === "text") {
        return {
          id: s.id,
          kind: s.kind,
          title: pack(s.title),
          text: pack(s.text),
        };
      }
      if (s.kind === "skills") {
        return {
          id: s.id,
          kind: s.kind,
          title: pack(s.title),
          groups: s.groups.map((g) => ({
            id: g.id,
            name: pack(g.name),
            items: g.items.map((item) => pack(item)),
          })),
        };
      }
      return {
        id: s.id,
        kind: s.kind,
        title: pack(s.title),
        entries: s.entries.map((e) => ({
          id: e.id,
          title: pack(e.title),
          subtitle: pack(e.subtitle),
          note: pack(e.note),
          summary: pack(e.summary),
          period: e.period,
          tags: e.tags,
          highlights: (e.highlights ?? []).map((h) => ({
            id: h.id,
            text: pack(h.text),
          })),
        })),
      };
    });
  return {
    languages: langs,
    ...(sectionId
      ? {}
      : {
          headline: pack(profile.headline),
          summary: pack(profile.summary),
        }),
    sections,
  };
}

const kinds = {
  offer: "answers a job offer",
  spontaneous: "spontaneous application (no offer)",
  agency: "through an agency",
};

export function applicationState(
  application: Application | null,
  scrubber: Scrubber,
): string {
  if (!application) return "No application is linked to this document.";
  const lines = [
    `ID: ${application.id}`,
    `Organisation: ${scrubber.scrub(application.company)}`,
    application.position && `Position: ${scrubber.scrub(application.position)}`,
    application.location && `Location: ${scrubber.scrub(application.location)}`,
    `Kind: ${kinds[application.kind]}`,
    application.description &&
      `The person's own description of the job: ${scrubber.scrub(application.description)}`,
  ];
  const offer = application.offer;
  if (offer) {
    lines.push(
      "Offer summary (confirmed by the person):",
      `- Missions: ${scrubber.scrub(offer.missions.join("; ")) || "—"}`,
      `- Requirements: ${scrubber.scrub(offer.requirements.join("; ")) || "—"}`,
      `- Keywords: ${scrubber.scrub(offer.keywords.join(", ")) || "—"}`,
      offer.contract && `- Contract: ${scrubber.scrub(offer.contract)}`,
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

/** Full sanitized application record for `get_application` or focused `/applications/:id`. */
export function applicationDetail(
  store: Store,
  a: Application,
  scrubber: Scrubber,
  ref = today(),
) {
  const shown = shownStatus(a, store.settings, ref);
  const waiting = shown === "sent" || shown === "no_response";
  const docs = store.documents
    .filter((d) => d.applicationId === a.id)
    .map((d) => ({
      id: d.id,
      kind: d.kind,
      title: scrubber.scrub(d.title),
      lang: d.lang,
      sentAt: d.sentAt ? d.sentAt.slice(0, 10) : null,
    }));
  return {
    id: a.id,
    company: scrubber.scrub(a.company),
    position: scrubber.scrub(a.position),
    kind: a.kind,
    kindLabel: kindLabel(a.kind, "en"),
    status: shown,
    statusLabel: statusLabel(shown, "en"),
    location: scrubber.scrub(a.location),
    channel: a.channel ? channelLabel(a.channel, "en") : "",
    channelId: a.channel,
    lang: a.lang,
    appliedOn: a.appliedOn || null,
    daysWithoutAnswer: waiting ? daysWithoutAnswer(a, ref) : null,
    next: a.next
      ? { date: a.next.date, note: scrubber.scrub(a.next.note) }
      : null,
    description: scrubber.scrub(a.description),
    offerUrl: a.offerUrl || null,
    offer: a.offer
      ? {
          missions: a.offer.missions.map(scrubber.scrub),
          requirements: a.offer.requirements.map(scrubber.scrub),
          keywords: a.offer.keywords.map(scrubber.scrub),
          contract: scrubber.scrub(a.offer.contract),
          language: a.offer.language,
        }
      : null,
    // Event places are excluded (private meeting rooms, links, addresses).
    events: [...a.events]
      .sort((x, y) => sortKey(x.date).localeCompare(sortKey(y.date)))
      .map((e) => ({
        id: e.id,
        date: e.date,
        time: e.time || undefined,
        kind: e.kind,
        kindLabel: eventLabel(e.kind, "en"),
        note: scrubber.scrub(e.note),
      })),
    documents: docs,
  };
}

/** Sanitized activities list for `list_activities` (never includes `place`). */
export function activitiesList(
  store: Store,
  scrubber: Scrubber,
  days = 90,
  ref = today(),
) {
  const cutoff = days > 0 ? addDays(ref, -days) : "";
  return [...store.activities]
    .filter((a) => !cutoff || startOf(a.date) >= cutoff)
    .sort((a, b) => sortKey(b.date).localeCompare(sortKey(a.date)))
    .slice(0, 60)
    .map((a) => ({
      id: a.id,
      date: a.date,
      time: a.time || undefined,
      kind: a.kind,
      kindLabel: activityLabel(a.kind, "en"),
      organisation: scrubber.scrub(a.organisation),
      title: scrubber.scrub(a.title),
      detail: scrubber.scrub(a.detail),
      outcome: scrubber.scrub(a.outcome),
    }));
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

const weekday = (iso: string) =>
  new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-GB", {
    weekday: "long",
    timeZone: "UTC",
  });

const list = (title: string, lines: string[]) =>
  lines.length ? [`${title}:`, ...lines].join("\n") : "";

const named = (a: Application, scrub: (s: string) => string) =>
  `${scrub(a.company) || "(no organisation)"}${a.position ? ` (${scrub(a.position)})` : ""}`;

function todoPart(store: Store, ref: string, scrubber: Scrubber) {
  const a = attention(store, ref);
  const week = addDays(ref, -7);
  const month = ref.slice(0, 7);
  const sentSince = (from: string) =>
    store.applications.filter(
      (x) => x.appliedOn && startOf(x.appliedOn) >= from,
    ).length;
  const openCount = store.applications.filter((x) =>
    openStatuses.includes(shownStatus(x, store.settings, ref)),
  ).length;
  const answered = store.applications.filter((x) =>
    x.events.some((e) => answerKinds.includes(e.kind)),
  ).length;
  const upcoming = [
    ...store.applications.flatMap((app) =>
      app.events
        .filter(
          (e) =>
            eventInfo[e.kind].scheduled &&
            startOf(e.date) >= ref &&
            startOf(e.date) <= addDays(ref, 14),
        )
        .map((e) => ({
          date: e.date,
          time: e.time,
          what: `${eventLabel(e.kind, "en")} with ${named(app, scrubber.scrub)} [${app.id}]${e.note ? `: ${scrubber.scrub(e.note)}` : ""}`,
        })),
    ),
    ...store.activities
      .filter(
        (act) =>
          startOf(act.date) >= ref && startOf(act.date) <= addDays(ref, 14),
      )
      .map((act) => ({
        date: act.date,
        time: act.time,
        what: `${activityLabel(act.kind, "en")}: ${scrubber.scrub(act.title)}${act.organisation ? ` (${scrubber.scrub(act.organisation)})` : ""} [${act.id}]`,
      })),
  ].sort((x, y) => sortKey(x.date).localeCompare(sortKey(y.date)));

  return [
    `Today: ${ref} (${weekday(ref)})`,
    `Progress: ${openCount} open applications (${store.applications.length} total, ${answered} answered), ${sentSince(week)} sent in the last 7 days, ${sentSince(`${month}-01`)} sent this month, ${store.activities.filter((x) => startOf(x.date).startsWith(month)).length} activities this month.`,
    list(
      "Upcoming (next 14 days)",
      upcoming.map(
        (u) => `- ${[u.date, u.time].filter(Boolean).join(" ")} ${u.what}`,
      ),
    ),
    list(
      "Next steps due",
      a.due.map(
        (app) =>
          `- ${named(app, scrubber.scrub)} [${app.id}]: ${scrubber.scrub(app.next?.note || "") || "next step"} (${app.next?.date})`,
      ),
    ),
    list(
      `Without news for ${store.settings.staleDays}+ days`,
      a.quiet.map(
        ({ application: app, days }) =>
          `- ${named(app, scrubber.scrub)} [${app.id}]: last news ${lastNews(app)} (${days} days ago)`,
      ),
    ),
    list(
      "Activities missing an outcome",
      a.toComplete.map(
        (act) =>
          `- ${act.date} ${scrubber.scrub(act.title)} [${act.id}]${act.organisation ? ` (${scrubber.scrub(act.organisation)})` : ""}`,
      ),
    ),
    list(
      "Applications being prepared",
      a.preparing.map((app) => `- ${named(app, scrubber.scrub)} [${app.id}]`),
    ),
  ]
    .filter(Boolean)
    .join("\n\n");
}

function applicationsIndex(store: Store, ref: string, scrubber: Scrubber) {
  const recent = (a: Application) => a.appliedOn || a.createdAt.slice(0, 10);
  const byRecent = (a: Application, b: Application) =>
    sortKey(recent(b)).localeCompare(sortKey(recent(a)));
  const open = store.applications
    .filter((a) => openStatuses.includes(shownStatus(a, store.settings, ref)))
    .sort(byRecent);
  const closed = store.applications
    .filter((a) => !open.includes(a))
    .sort(byRecent);
  const line = (a: Application) => {
    const shown = shownStatus(a, store.settings, ref);
    const meta = [
      statusLabel(shown, "en"),
      a.appliedOn && `sent ${a.appliedOn}`,
      `lang:${a.lang}`,
      a.offer ? "offer:saved" : a.offerUrl ? "offer:url" : "",
    ]
      .filter(Boolean)
      .join(", ");
    return `- [${a.id}] ${named(a, scrubber.scrub)} — ${meta}`;
  };
  const lines = [
    ...open.slice(0, 60).map(line),
    ...closed.slice(0, 20).map(line),
  ];
  const hidden = store.applications.length - lines.length;
  if (hidden > 0) lines.push(`(${hidden} older closed applications omitted)`);
  if (!lines.length) return "No applications recorded yet.";
  return `${lines.join("\n")}\n(Call get_application with an id for full events, description and offer summary.)`;
}

function documentsIndex(store: Store, scrubber: Scrubber) {
  if (!store.documents.length) return "No documents yet.";
  const byId = new Map(store.applications.map((a) => [a.id, a]));
  const lines = [...store.documents]
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .slice(0, 40)
    .map((d) => {
      const app = d.applicationId ? byId.get(d.applicationId) : undefined;
      return `- [${d.id}] ${d.kind === "cv" ? "CV" : "Letter"} "${scrubber.scrub(d.title)}" (${langName(d.lang, "en")}, ${d.sentAt ? `sent ${d.sentAt.slice(0, 10)}` : "draft"}${app ? `, for ${scrubber.scrub(app.company)} [${app.id}]` : ""})`;
    });
  return `${lines.join("\n")}\n(Call get_document with an id to read any document's full text and keys.)`;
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

export interface EditorContext {
  doc: Doc;
  application: Application | null;
  pagination: Pagination;
}

/** Route-aware context parts for the unified assistant (everywhere, including the Editor). */
export function workspaceParts(
  store: Store,
  pathname: string,
  editor?: EditorContext,
  ref = today(),
): ContextPart[] {
  const appMatch = /^\/applications\/([^/]+)$/.exec(pathname);
  const focusedApp =
    editor?.application ??
    (appMatch
      ? (store.applications.find((a) => a.id === appMatch[1]) ?? null)
      : null);
  const scrubber = buildScrubber(store, focusedApp);
  const parts: ContextPart[] = [
    {
      name: "today",
      heading: "Today & Progress",
      value: todoPart(store, ref, scrubber),
    },
  ];

  if (editor) {
    const profile = editor.doc.frozen?.profile ?? store.profile;
    parts.push(
      {
        name: "focus",
        heading: "Current page",
        value: `Editing ${editor.doc.kind === "cv" ? "CV" : "cover letter"} [${editor.doc.id}]: "${scrubber.scrub(editor.doc.title)}" (${editor.doc.lang}).`,
      },
      {
        name: "document",
        heading: "Document (current state)",
        value: JSON.stringify(
          editor.doc.kind === "cv"
            ? cvState(editor.doc, profile, scrubber)
            : letterState(editor.doc, profile, editor.application, scrubber),
        ),
      },
      {
        name: "profile_letter",
        heading: "Profile of the person (read-only digest)",
        value:
          editor.doc.kind === "letter"
            ? profileDigest(profile, editor.doc.lang, scrubber)
            : undefined,
      },
      {
        name: "application",
        heading: "Application",
        value: applicationState(editor.application, scrubber),
      },
      {
        name: "pages",
        heading: "Pages",
        value: pageState(editor.pagination),
      },
    );
  } else if (focusedApp) {
    parts.push({
      name: "focus",
      heading: "Current page",
      value: `Viewing application [${focusedApp.id}].\n${JSON.stringify(applicationDetail(store, focusedApp, scrubber, ref))}`,
    });
  } else if (pathname.startsWith("/profile")) {
    const langs = profileLanguages(store.profile);
    const sectionList = store.profile.sections
      .map(
        (s) =>
          `${s.id} (${s.kind}: "${scrubber.scrub(tr(s.title, langs[0]))}")`,
      )
      .join(", ");
    parts.push({
      name: "focus",
      heading: "Current page",
      value: `Viewing Profile. Active languages: ${langs.join(", ")}. Sections: ${sectionList || "none"}. (Call get_profile to read full entries and wording.)`,
    });
  } else {
    parts.push({
      name: "focus",
      heading: "Current page",
      value: `Viewing ${pathname || "/"}.`,
    });
  }

  parts.push(
    {
      name: "applications",
      heading: "Applications",
      value: applicationsIndex(store, ref, scrubber),
    },
    {
      name: "documents",
      heading: "Documents",
      value: documentsIndex(store, scrubber),
    },
  );
  return parts;
}

/** Convenience builder for Editor paste mode / document-only state. */
export function contextParts(
  doc: Doc,
  profile: Profile,
  application: Application | null,
  pagination: Pagination,
  store?: Store,
): ContextPart[] {
  const scrubber = buildScrubber(
    store ?? {
      format: "carnet-data",
      version: 1,
      demo: false,
      startedAt: "",
      updatedAt: "",
      profile,
      applications: application ? [application] : [],
      activities: [],
      documents: [doc],
      files: [],
      settings: {
        staleDays: 14,
        noResponseDays: 30,
        defaultAccent: "#18181b",
        accents: ["#18181b"],
        report: {
          name: "",
          subtitle: "",
          organisation: "",
          registration: "",
          since: "",
        },
      },
    },
    application,
  );
  return [
    {
      name: "document",
      heading: "Document (current state)",
      value: JSON.stringify(
        doc.kind === "cv"
          ? cvState(doc, profile, scrubber)
          : letterState(doc, profile, application, scrubber),
      ),
    },
    {
      name: "profile",
      heading: "Profile of the person (read-only)",
      value:
        doc.kind === "letter"
          ? profileDigest(profile, doc.lang, scrubber)
          : undefined,
    },
    {
      name: "application",
      heading: "Application",
      value: applicationState(application, scrubber),
    },
    { name: "pages", heading: "Pages", value: pageState(pagination) },
  ];
}

/** First application waiting for a follow-up (for starters). */
export function followUpCandidate(store: Store, ref = today()) {
  return attention(store, ref).quiet[0]?.application ?? null;
}

/** Next upcoming interview or test (for starters). */
export function nextInterview(store: Store, ref = today()) {
  let best: { app: Application; date: string } | null = null;
  for (const app of store.applications) {
    for (const e of app.events) {
      if (!eventInfo[e.kind].scheduled) continue;
      if (startOf(e.date) < ref) continue;
      if (!best || sortKey(e.date) < sortKey(best.date))
        best = { app, date: e.date };
    }
  }
  return best?.app ?? null;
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
