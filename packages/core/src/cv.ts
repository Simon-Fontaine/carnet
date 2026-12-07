/**
 * A CV is a selection of the profile: which sections, entries and bullets,
 * in which order, plus texts adapted for this CV only (the layout).
 * `resolveCv` turns a layout and a profile into exactly what the page shows;
 * `cvEdit` holds the pure functions that change a layout.
 *
 * Text keys: "headline", "summary", "title:<section>",
 * "<section>:<entry>:<field>" (entries: title, subtitle, note, tags, summary;
 * skill groups: name, items), "<section>:<entry>:b:<bullet>" and
 * "<section>:text". Bullets whose id starts with "x-" exist only in this CV.
 */
import { displayUrl, formatPeriod, formatPlace } from "./format.ts";
import { labelsFor } from "./labels.ts";
import type { Entry, Profile, Section } from "./schema.ts";
import { type Lang, tr } from "./text.ts";

/** A text adapted for one document, per language. */
export type TextOverride = Partial<Record<Lang, string>>;

/** Lines of an entry that can be hidden in one CV. */
export type EntryLine = "tags" | "summary" | "place" | "period";

export interface CvEntry {
  /** Id of the profile entry (or skill group). */
  id: string;
  /** Included bullet ids, in order. Absent = every bullet of the profile. */
  bullets?: string[];
  hide?: EntryLine[];
}

export interface CvSection {
  /** Id of a profile section, or "summary" for the profile's summary. */
  id: string;
  on: boolean;
  /** Included entries, in order. Absent = every entry of the profile. */
  entries?: CvEntry[];
}

/** What a CV keeps of the profile and how it words it. */
export interface CvLayout {
  sections: CvSection[];
  text: Record<string, TextOverride>;
}

export const SUMMARY = "summary";

/** The template a document is printed with; sent documents keep theirs. */
export const TEMPLATE = { id: "classic", version: 1 } as const;
export type TemplateRef = { id: string; version: number };

export interface Field {
  key: string;
  value: string;
  /** The profile's text. */
  base: string;
  /** True when this document changes the profile's text. */
  adapted: boolean;
}

function field(
  text: CvLayout["text"],
  key: string,
  base: string,
  lang: Lang,
): Field {
  const own = text[key]?.[lang];
  return {
    key,
    base,
    value: own ?? base,
    adapted: own !== undefined && own !== base,
  };
}

export interface Contact {
  label: string;
  url?: string;
}

export interface HeaderView {
  name: string;
  headline: Field;
  lines: Contact[][];
  /** data: URL of the photo, when it is shown. */
  photo?: string;
}

export interface HeaderOptions {
  /** Printed only when given (private CVs and letters). */
  phone?: string;
  /** True to use `profile.photo`, or an already-resolved `blob:`/`data:` URL. */
  photo?: boolean | string;
}

export function headerOf(
  profile: Profile,
  lang: Lang,
  headline: Field,
  options: HeaderOptions = {},
): HeaderView {
  const labels = labelsFor(lang);
  const c = profile.contact;
  const phone = options.phone?.trim();
  const place = formatPlace(c.location, lang);
  const first: Contact[] = [
    ...(c.email ? [{ label: c.email, url: `mailto:${c.email}` }] : []),
    ...(phone
      ? [{ label: phone, url: `tel:${phone.replace(/[^\d+]/g, "")}` }]
      : []),
    ...(place ? [{ label: place }] : []),
  ];
  const second: Contact[] = [
    ...(c.website
      ? [
          {
            label: `${labels.portfolio}${labels.colon}${displayUrl(c.website)}`,
            url: c.website,
          },
        ]
      : []),
    ...(c.links ?? []).map((link) => ({ label: link.label, url: link.url })),
  ];
  return {
    name: profile.name,
    headline,
    lines: [first, second].filter((line) => line.length > 0),
    photo:
      typeof options.photo === "string"
        ? options.photo || undefined
        : options.photo && profile.photo
          ? profile.photo
          : undefined,
  };
}

/** Ids a section offers (entries or skill groups), in profile order. */
export function availableIds(section: Section | undefined): string[] {
  if (!section) return [];
  if (section.kind === "entries") return section.entries.map((e) => e.id);
  if (section.kind === "skills") return section.groups.map((g) => g.id);
  return [];
}

function entryOf(section: Section | undefined, id: string): Entry | undefined {
  return section?.kind === "entries"
    ? section.entries.find((e) => e.id === id)
    : undefined;
}

const sectionOf = (profile: Profile, id: string) =>
  profile.sections.find((s) => s.id === id);

/** The section's included entries, in order (missing ids are dropped). */
export function includedEntries(
  cvSection: CvSection,
  profile: Profile,
): CvEntry[] {
  const available = availableIds(sectionOf(profile, cvSection.id));
  const entries = cvSection.entries ?? available.map((id) => ({ id }));
  return entries.filter((e) => available.includes(e.id));
}

export const isLocal = (bulletId: string) => bulletId.startsWith("x-");

export function bulletKey(
  sectionId: string,
  entryId: string,
  bulletId: string,
) {
  return `${sectionId}:${entryId}:b:${bulletId}`;
}

/** Included bullet ids of an entry, in order. */
export function includedBullets(
  layout: CvLayout,
  sectionId: string,
  entry: CvEntry,
  profile: Profile,
): string[] {
  const highlights =
    entryOf(sectionOf(profile, sectionId), entry.id)?.highlights ?? [];
  const ids = entry.bullets ?? highlights.map((h) => h.id);
  return ids.filter((id) =>
    isLocal(id)
      ? Boolean(layout.text[bulletKey(sectionId, entry.id, id)])
      : highlights.some((h) => h.id === id),
  );
}

export interface BulletView {
  id: string;
  local: boolean;
  text: Field;
}

export interface EntryView {
  id: string;
  /** "<section>:<entry>", links the page, the outline and the assistant. */
  block: string;
  title: Field;
  titleUrl?: string;
  note?: Field;
  subtitle?: Field;
  subtitleUrl?: string;
  period?: string;
  place?: string;
  tags?: Field;
  summary?: Field;
  bullets: BulletView[];
}

export interface SkillLineView {
  id: string;
  block: string;
  label: Field;
  value: Field;
}

export type SectionView =
  | { kind: "summary"; id: string; title: Field; text: Field }
  | { kind: "entries"; id: string; title: Field; entries: EntryView[] }
  | { kind: "skills"; id: string; title: Field; lines: SkillLineView[] }
  | { kind: "text"; id: string; title: Field; text: Field };

export interface CvView {
  lang: Lang;
  header: HeaderView;
  sections: SectionView[];
  /** Colour of the name and the section titles. */
  accent: string;
}

export const DEFAULT_ACCENT = "#111111";

export interface CvOptions extends HeaderOptions {
  accent?: string;
}

/** Items of a skill group on one line: ", " or, when an item has commas or dashes, "; ". */
function joinItems(items: string[], lang: Lang) {
  const compound = items.some((item) => /[,–]/.test(item));
  return items.join(compound ? labelsFor(lang).listSeparator : ", ");
}

export function resolveCv(
  layout: CvLayout,
  profile: Profile,
  lang: Lang,
  options: CvOptions = {},
): CvView {
  const labels = labelsFor(lang);
  const f = (key: string, base: string) => field(layout.text, key, base, lang);
  const sections: SectionView[] = [];

  for (const cvSection of normalizeSections(layout.sections, profile)) {
    if (!cvSection.on) continue;
    const sid = cvSection.id;
    if (sid === SUMMARY) {
      sections.push({
        kind: "summary",
        id: sid,
        title: f(`title:${SUMMARY}`, labels.summary),
        text: f(SUMMARY, tr(profile.summary, lang)),
      });
      continue;
    }
    const section = sectionOf(profile, sid);
    if (!section) continue;
    const title = f(`title:${sid}`, tr(section.title, lang));

    if (section.kind === "text") {
      sections.push({
        kind: "text",
        id: sid,
        title,
        text: f(`${sid}:text`, tr(section.text, lang)),
      });
      continue;
    }

    const entries = includedEntries(cvSection, profile);
    if (section.kind === "skills") {
      sections.push({
        kind: "skills",
        id: sid,
        title,
        lines: entries.map((entry): SkillLineView => {
          const group = section.groups.find((g) => g.id === entry.id);
          return {
            id: entry.id,
            block: `${sid}:${entry.id}`,
            label: f(`${sid}:${entry.id}:name`, tr(group?.name, lang)),
            value: f(
              `${sid}:${entry.id}:items`,
              joinItems(
                (group?.items ?? []).map((item) => tr(item, lang)),
                lang,
              ),
            ),
          };
        }),
      });
      continue;
    }

    const views = entries.map((cvEntry): EntryView => {
      const id = cvEntry.id;
      const key = (name: string) => `${sid}:${id}:${name}`;
      const hide = new Set<EntryLine>(cvEntry.hide ?? []);
      const source = entryOf(section, id) as Entry;
      const optional = (name: EntryLine, base: string | undefined) =>
        hide.has(name) || !base ? undefined : f(key(name), base);
      const subtitle = tr(source.subtitle, lang);
      const note = tr(source.note, lang);
      const link = source.url ?? source.repository;
      return {
        id,
        block: `${sid}:${id}`,
        title: f(key("title"), tr(source.title, lang)),
        titleUrl: subtitle ? undefined : link,
        note: note ? f(key("note"), note) : undefined,
        subtitle: subtitle ? f(key("subtitle"), subtitle) : undefined,
        subtitleUrl: subtitle ? source.url : undefined,
        period:
          hide.has("period") || !source.period
            ? undefined
            : formatPeriod(source.period, lang, labels.present),
        place: hide.has("place")
          ? undefined
          : formatPlace(source.location, lang) || undefined,
        tags: optional("tags", source.tags?.join(", ")),
        summary: optional("summary", tr(source.summary, lang)),
        bullets: includedBullets(layout, sid, cvEntry, profile).map(
          (bulletId): BulletView => {
            const highlight = source.highlights?.find((h) => h.id === bulletId);
            return {
              id: bulletId,
              local: isLocal(bulletId),
              text: f(bulletKey(sid, id, bulletId), tr(highlight?.text, lang)),
            };
          },
        ),
      };
    });
    sections.push({ kind: "entries", id: sid, title, entries: views });
  }

  return {
    lang,
    header: headerOf(
      profile,
      lang,
      f("headline", tr(profile.headline, lang)),
      options,
    ),
    sections,
    accent: options.accent || DEFAULT_ACCENT,
  };
}

/** Every editable text of a resolved CV, by key. */
export function fieldByKey(view: CvView, key: string): Field | undefined {
  if (view.header.headline.key === key) return view.header.headline;
  for (const section of view.sections) {
    if (section.title.key === key) return section.title;
    if (section.kind === "summary" || section.kind === "text") {
      if (section.text.key === key) return section.text;
    } else if (section.kind === "skills") {
      for (const line of section.lines)
        for (const f of [line.label, line.value]) if (f.key === key) return f;
    } else {
      for (const entry of section.entries) {
        const fields = [
          entry.title,
          entry.note,
          entry.subtitle,
          entry.tags,
          entry.summary,
          ...entry.bullets.map((b) => b.text),
        ];
        for (const f of fields) if (f?.key === key) return f;
      }
    }
  }
  return undefined;
}

/**
 * Every profile section (and the summary) exactly once, in the CV's order;
 * sections the CV doesn't know yet are added at the end, switched off.
 */
export function normalizeSections(
  sections: CvSection[],
  profile: Profile,
): CvSection[] {
  const all = [SUMMARY, ...profile.sections.map((s) => s.id)];
  const known = sections.filter(
    (s, i) =>
      all.includes(s.id) && sections.findIndex((t) => t.id === s.id) === i,
  );
  const missing = all
    .filter((id) => !known.some((s) => s.id === id))
    .map((id): CvSection => ({ id, on: false }));
  return [...known, ...missing];
}

/** A new CV: every section of the profile, the summary off. */
export function defaultLayout(profile: Profile): CvLayout {
  return {
    sections: [
      { id: SUMMARY, on: false },
      ...profile.sections.map((s) => ({ id: s.id, on: true })),
    ],
    text: {},
  };
}

export function move<T>(list: T[], from: number, to: number): T[] {
  const copy = [...list];
  const [item] = copy.splice(from, 1);
  copy.splice(to, 0, item);
  return copy;
}

function updateSection<L extends CvLayout>(
  layout: L,
  profile: Profile,
  id: string,
  change: (section: CvSection) => CvSection,
): L {
  return {
    ...layout,
    sections: normalizeSections(layout.sections, profile).map((s) =>
      s.id === id ? change(s) : s,
    ),
  };
}

function setOverride<L extends CvLayout>(
  layout: L,
  key: string,
  lang: Lang,
  value: string | undefined,
): L {
  const current = { ...(layout.text[key] ?? {}) };
  if (value === undefined) delete current[lang];
  else current[lang] = value;
  const text = { ...layout.text };
  if (Object.keys(current).length === 0) delete text[key];
  else text[key] = current;
  return { ...layout, text };
}

export const cvEdit = {
  setSection<L extends CvLayout>(
    layout: L,
    profile: Profile,
    id: string,
    on: boolean,
  ): L {
    return updateSection(layout, profile, id, (s) => ({ ...s, on }));
  },
  moveSection<L extends CvLayout>(
    layout: L,
    profile: Profile,
    from: number,
    to: number,
  ): L {
    return {
      ...layout,
      sections: move(normalizeSections(layout.sections, profile), from, to),
    };
  },
  /** Reorder sections by id; ids not listed keep their place after the others. */
  orderSections<L extends CvLayout>(
    layout: L,
    profile: Profile,
    ids: string[],
  ): L {
    const all = normalizeSections(layout.sections, profile);
    const listed = ids
      .map((id) => all.find((s) => s.id === id))
      .filter((s): s is CvSection => Boolean(s));
    return {
      ...layout,
      sections: [...listed, ...all.filter((s) => !ids.includes(s.id))],
    };
  },
  setEntry<L extends CvLayout>(
    layout: L,
    profile: Profile,
    sectionId: string,
    id: string,
    included: boolean,
  ): L {
    return updateSection(layout, profile, sectionId, (s) => {
      const entries = includedEntries(s, profile);
      const has = entries.some((e) => e.id === id);
      if (has === included) return s;
      return {
        ...s,
        on: included ? true : s.on,
        entries: included
          ? [...entries, { id }]
          : entries.filter((e) => e.id !== id),
      };
    });
  },
  moveEntry<L extends CvLayout>(
    layout: L,
    profile: Profile,
    sectionId: string,
    from: number,
    to: number,
  ): L {
    return updateSection(layout, profile, sectionId, (s) => ({
      ...s,
      entries: move(includedEntries(s, profile), from, to),
    }));
  },
  orderEntries<L extends CvLayout>(
    layout: L,
    profile: Profile,
    sectionId: string,
    ids: string[],
  ): L {
    return updateSection(layout, profile, sectionId, (s) => {
      const entries = includedEntries(s, profile);
      const listed = ids
        .map((id) => entries.find((e) => e.id === id))
        .filter((e): e is CvEntry => Boolean(e));
      return {
        ...s,
        entries: [...listed, ...entries.filter((e) => !ids.includes(e.id))],
      };
    });
  },
  updateEntry<L extends CvLayout>(
    layout: L,
    profile: Profile,
    sectionId: string,
    id: string,
    change: (entry: CvEntry, bullets: string[]) => CvEntry,
  ): L {
    return updateSection(layout, profile, sectionId, (s) => ({
      ...s,
      entries: includedEntries(s, profile).map((e) =>
        e.id === id
          ? change(e, includedBullets(layout, sectionId, e, profile))
          : e,
      ),
    }));
  },
  setBullet<L extends CvLayout>(
    layout: L,
    profile: Profile,
    sectionId: string,
    id: string,
    bulletId: string,
    included: boolean,
  ): L {
    return cvEdit.updateEntry(layout, profile, sectionId, id, (e, bullets) => {
      const has = bullets.includes(bulletId);
      if (has === included) return { ...e, bullets };
      return {
        ...e,
        bullets: included
          ? [...bullets, bulletId]
          : bullets.filter((b) => b !== bulletId),
      };
    });
  },
  moveBullet<L extends CvLayout>(
    layout: L,
    profile: Profile,
    sectionId: string,
    id: string,
    from: number,
    to: number,
  ): L {
    return cvEdit.updateEntry(layout, profile, sectionId, id, (e, bullets) => ({
      ...e,
      bullets: move(bullets, from, to),
    }));
  },
  orderBullets<L extends CvLayout>(
    layout: L,
    profile: Profile,
    sectionId: string,
    id: string,
    ids: string[],
  ): L {
    return cvEdit.updateEntry(layout, profile, sectionId, id, (e, bullets) => {
      const listed = ids.filter((b) => bullets.includes(b));
      return {
        ...e,
        bullets: [...listed, ...bullets.filter((b) => !listed.includes(b))],
      };
    });
  },
  /** Add a bullet that exists only in this CV, after `afterId` (or at the end). */
  addBullet<L extends CvLayout>(
    layout: L,
    profile: Profile,
    sectionId: string,
    id: string,
    lang: Lang,
    newBulletId: string,
    afterId?: string,
    text = "",
  ): L {
    const next = cvEdit.updateEntry(
      layout,
      profile,
      sectionId,
      id,
      (e, bullets) => {
        const at = afterId ? bullets.indexOf(afterId) + 1 : bullets.length;
        const copy = [...bullets];
        copy.splice(at > 0 ? at : bullets.length, 0, newBulletId);
        return { ...e, bullets: copy };
      },
    );
    return setOverride(next, bulletKey(sectionId, id, newBulletId), lang, text);
  },
  removeBullet<L extends CvLayout>(
    layout: L,
    profile: Profile,
    sectionId: string,
    id: string,
    bulletId: string,
  ): L {
    const next = cvEdit.updateEntry(
      layout,
      profile,
      sectionId,
      id,
      (e, bullets) => ({
        ...e,
        bullets: bullets.filter((b) => b !== bulletId),
      }),
    );
    if (!isLocal(bulletId)) return next;
    const text = { ...next.text };
    delete text[bulletKey(sectionId, id, bulletId)];
    return { ...next, text };
  },
  setLine<L extends CvLayout>(
    layout: L,
    profile: Profile,
    sectionId: string,
    id: string,
    line: EntryLine,
    hidden: boolean,
  ): L {
    return cvEdit.updateEntry(layout, profile, sectionId, id, (e) => {
      const hide = new Set(e.hide ?? []);
      if (hidden) hide.add(line);
      else hide.delete(line);
      return { ...e, hide: [...hide] };
    });
  },
  /** Set a text for one language; the profile's own text removes the override. */
  setText<L extends CvLayout>(
    layout: L,
    key: string,
    lang: Lang,
    value: string,
    base: string,
    local: boolean,
  ): L {
    return setOverride(
      layout,
      key,
      lang,
      value === base && !local ? undefined : value,
    );
  },
  resetText<L extends CvLayout>(layout: L, key: string, lang: Lang): L {
    return setOverride(layout, key, lang, undefined);
  },
};
