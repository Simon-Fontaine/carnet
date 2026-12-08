/**
 * Changes proposed to a CV or a letter, by the assistant or by an answer
 * pasted from another AI. A change names what it touches with the stable
 * keys of the document (packages/core/src/cv.ts): it is checked, shown on
 * the page, and applied only once accepted. The profile itself never
 * changes here.
 */
import {
  bulletKey,
  cvEdit,
  fieldByKey,
  includedBullets,
  includedEntries,
  isLocal,
  normalizeSections,
} from "@carnet/core/cv";
import type { Profile } from "@carnet/core/profile";
import { LANG_CODE_RE, langName, tr } from "@carnet/core/text";
import { z } from "zod";
import { t, uiLang } from "~/i18n";
import { cvView, docProfile, letterView } from "~/lib/docs";
import { getStore, newId } from "~/lib/store";
import type {
  Application,
  CvDoc,
  Doc,
  Lang,
  LetterDoc,
  Store,
} from "~/lib/types";
import { restorePlaceholders } from "./privacy";

export const editOps = [
  "set_text",
  "add_bullet",
  "remove_bullet",
  "show",
  "hide",
  "reorder",
  "add_paragraph",
  "remove_paragraph",
  "set_lang",
] as const;

const reason = z.string().max(600).optional();
const key = z.string().min(1).max(200);

/** One change, as the assistant writes it. */
export const editSchema = z.discriminatedUnion("op", [
  z.object({
    op: z.literal("set_text"),
    key,
    text: z.string().max(4000),
    reason,
  }),
  z.object({
    op: z.literal("add_bullet"),
    key,
    after: key.optional(),
    text: z.string().min(1).max(1500),
    reason,
  }),
  z.object({ op: z.literal("remove_bullet"), key, reason }),
  z.object({ op: z.literal("show"), key, reason }),
  z.object({ op: z.literal("hide"), key, reason }),
  z.object({
    op: z.literal("reorder"),
    key,
    order: z.array(key).min(2).max(60),
    reason,
  }),
  z.object({
    op: z.literal("add_paragraph"),
    after: key.optional(),
    text: z.string().min(1).max(4000),
    reason,
  }),
  z.object({ op: z.literal("remove_paragraph"), key, reason }),
  z.object({
    op: z.literal("set_lang"),
    lang: z.string().regex(LANG_CODE_RE),
    reason,
  }),
]);
export type Edit = z.infer<typeof editSchema>;

/** The same, for the providers' tool definitions (one flat object: every provider reads it). */
export const editJsonSchema = {
  type: "object",
  properties: {
    op: { type: "string", enum: editOps },
    key: {
      type: "string",
      description:
        'set_text: the text\'s key. add_bullet: the entry ("section:entry"). remove_bullet: the bullet\'s key. show/hide: a section id, an entry ("section:entry") or a bullet\'s key. reorder: "sections", a section id (its entries) or an entry (its bullets). remove_paragraph: the paragraph\'s key.',
    },
    text: {
      type: "string",
      description:
        "set_text, add_bullet, add_paragraph: the new text, plain, in the document's language.",
    },
    after: {
      type: "string",
      description:
        "add_bullet: the bullet key to insert after. add_paragraph: the paragraph key to insert after. Omit to add at the end.",
    },
    order: {
      type: "array",
      items: { type: "string" },
      description: "reorder: the ids or keys, in the new order.",
    },
    lang: {
      type: "string",
      description:
        'set_lang: the document\'s new language code (e.g. "fr", "en", "nl", "de").',
    },
    reason: {
      type: "string",
      description: "Why, in one short sentence for the person.",
    },
  },
  required: ["op"],
} as const;

/** A change waiting for the person's decision. */
export interface Proposal {
  id: string;
  edit: Edit;
  /** The language the change is written for. */
  lang: Lang;
  /** What it touches, for the list: "Point · Chargée de communication". */
  label: string;
  before: string;
  after: string;
  /** The page block to mark. */
  block: string | null;
  /** Figures and names found nowhere in the profile, the document or the offer. */
  unknown: string[];
  /** A new paragraph or bullet gets its id when proposed, so the preview and the result match. */
  newId?: string;
  /** Where it came from: an assistant message, or "paste". */
  source: string;
}

export type Source = Pick<
  Store,
  "profile" | "photoSha" | "snapshots" | "settings"
>;

/** "experience:abc:b:x-1" → { section, entry, bullet }. */
function splitKey(value: string) {
  const [section, entry, field, bullet] = value.split(":");
  return { section, entry, field, bullet };
}

/** The page block a key belongs to. */
export function blockOf(value: string): string {
  if (value === "headline") return "header";
  if (value.startsWith("title:")) return `section:${value.slice(6)}`;
  const parts = value.split(":");
  if (parts.length === 2 && parts[1] === "text") return value;
  if (parts.length >= 2 && !value.startsWith("p:"))
    return `${parts[0]}:${parts[1]}`;
  return value;
}

function profileOf(doc: Doc, source: Source) {
  return docProfile(doc, source).profile;
}

function letterText(
  doc: LetterDoc,
  value: string,
  source: Source,
): string | undefined {
  if (value === "headline")
    return letterView(doc, source).header.headline.value;
  if (value.startsWith("p:"))
    return doc.paragraphs.find((p) => `p:${p.id}` === value)?.text;
  if (
    value === "recipient" ||
    value === "subject" ||
    value === "greeting" ||
    value === "closing"
  )
    return doc[value];
  return undefined;
}

class EditError extends Error {}
function fail(message: string): never {
  throw new EditError(message);
}

/**
 * Apply one change. Throws an EditError, with a reason the assistant can
 * act on, when the change doesn't fit the document.
 */
export function applyEdit(
  doc: Doc,
  edit: Edit,
  source: Source,
  options: { lang?: Lang; newId?: string } = {},
): Doc {
  const lang = options.lang ?? doc.lang;
  if (edit.op === "set_lang") return { ...doc, lang: edit.lang };
  if (doc.kind === "letter")
    return applyLetterEdit(doc, edit, lang, options.newId);
  return applyCvEdit(
    doc,
    edit,
    profileOf(doc, source),
    source,
    lang,
    options.newId,
  );
}

function applyLetterEdit(
  doc: LetterDoc,
  edit: Edit,
  lang: Lang,
  id?: string,
): LetterDoc {
  switch (edit.op) {
    case "set_text": {
      if (edit.key === "headline")
        return { ...doc, headline: { ...doc.headline, [lang]: edit.text } };
      if (edit.key.startsWith("p:")) {
        if (!doc.paragraphs.some((p) => `p:${p.id}` === edit.key))
          fail(`No paragraph ${edit.key}.`);
        return {
          ...doc,
          paragraphs: doc.paragraphs.map((p) =>
            `p:${p.id}` === edit.key ? { ...p, text: edit.text } : p,
          ),
        };
      }
      if (["recipient", "subject", "greeting", "closing"].includes(edit.key))
        return { ...doc, [edit.key]: edit.text };
      return fail(`No text ${edit.key} in the letter.`);
    }
    case "add_paragraph": {
      const paragraphs = [...doc.paragraphs];
      const paragraph = { id: id ?? newId(), text: edit.text };
      // One empty paragraph is replaced rather than kept.
      if (paragraphs.length === 1 && !paragraphs[0].text.trim())
        return { ...doc, paragraphs: [paragraph] };
      const at = edit.after
        ? paragraphs.findIndex((p) => `p:${p.id}` === edit.after) + 1
        : paragraphs.length;
      if (edit.after && at === 0) fail(`No paragraph ${edit.after}.`);
      paragraphs.splice(at, 0, paragraph);
      return { ...doc, paragraphs };
    }
    case "remove_paragraph": {
      if (!doc.paragraphs.some((p) => `p:${p.id}` === edit.key))
        fail(`No paragraph ${edit.key}.`);
      const paragraphs = doc.paragraphs.filter((p) => `p:${p.id}` !== edit.key);
      return {
        ...doc,
        paragraphs: paragraphs.length
          ? paragraphs
          : [{ id: newId(), text: "" }],
      };
    }
    case "reorder": {
      if (edit.key !== "paragraphs")
        fail('In a letter, only "paragraphs" can be reordered.');
      const listed = edit.order
        .map((k) => doc.paragraphs.find((p) => `p:${p.id}` === k))
        .filter((p) => p !== undefined);
      return {
        ...doc,
        paragraphs: [
          ...listed,
          ...doc.paragraphs.filter((p) => !listed.includes(p)),
        ],
      };
    }
    default:
      return fail(`"${edit.op}" is for CVs, not letters.`);
  }
}

function applyCvEdit(
  doc: CvDoc,
  edit: Edit,
  profile: Profile,
  source: Source,
  lang: Lang,
  id?: string,
): CvDoc {
  const sections = normalizeSections(doc.sections, profile);
  const sectionOf = (sid: string) => sections.find((s) => s.id === sid);
  const entryOf = (value: string) => {
    const { section, entry } = splitKey(value);
    const cvSection = sectionOf(section);
    const profileSection = profile.sections.find((s) => s.id === section);
    if (!cvSection || !profileSection) fail(`No section ${section}.`);
    const exists =
      profileSection?.kind === "entries"
        ? profileSection.entries.some((e) => e.id === entry)
        : profileSection?.kind === "skills" &&
          profileSection.groups.some((g) => g.id === entry);
    if (!exists) fail(`No entry ${value}.`);
    return {
      section,
      entry,
      included: includedEntries(
        cvSection as NonNullable<typeof cvSection>,
        profile,
      ).some((e) => e.id === entry),
    };
  };

  switch (edit.op) {
    case "set_text": {
      const view = cvView(doc, source, lang);
      const field = fieldByKey(view, edit.key);
      const local = /:b:x-/.test(edit.key);
      if (!field) {
        // A text of an entry the CV doesn't show yet, or a hidden line.
        const { section, entry, field: name } = splitKey(edit.key);
        if (!entry || !name || name === "b")
          fail(`No text ${edit.key} on this CV.`);
        entryOf(`${section}:${entry}`);
      }
      return cvEdit.setText(
        doc,
        edit.key,
        lang,
        edit.text,
        field?.base ?? "\u0000",
        local,
      );
    }
    case "add_bullet": {
      const { section, entry } = entryOf(edit.key);
      const after = edit.after ? splitKey(edit.after).bullet : undefined;
      let next = doc;
      if (!entryOf(edit.key).included)
        next = cvEdit.setEntry(next, profile, section, entry, true);
      return cvEdit.addBullet(
        next,
        profile,
        section,
        entry,
        lang,
        id ?? `x-${newId()}`,
        after,
        edit.text,
      );
    }
    case "remove_bullet": {
      const { section, entry, bullet } = splitKey(edit.key);
      const cvSection = sectionOf(section);
      const cvEntry =
        cvSection &&
        includedEntries(cvSection, profile).find((e) => e.id === entry);
      if (
        !cvEntry ||
        !includedBullets(doc, section, cvEntry, profile).includes(bullet)
      )
        fail(`No bullet ${edit.key} on this CV.`);
      return cvEdit.removeBullet(doc, profile, section, entry, bullet);
    }
    case "show":
    case "hide": {
      const on = edit.op === "show";
      const parts = edit.key.split(":");
      if (parts.length === 1) {
        if (!sectionOf(edit.key)) fail(`No section ${edit.key}.`);
        return cvEdit.setSection(doc, profile, edit.key, on);
      }
      if (parts.length === 2) {
        const { section, entry } = entryOf(edit.key);
        return cvEdit.setEntry(doc, profile, section, entry, on);
      }
      const { section, entry, bullet } = splitKey(edit.key);
      if (!entryOf(`${section}:${entry}`).included && on) {
        const shown = cvEdit.setEntry(doc, profile, section, entry, true);
        return cvEdit.setBullet(shown, profile, section, entry, bullet, true);
      }
      if (!on && isLocal(bullet))
        return cvEdit.removeBullet(doc, profile, section, entry, bullet);
      return cvEdit.setBullet(doc, profile, section, entry, bullet, on);
    }
    case "reorder": {
      if (edit.key === "sections")
        return cvEdit.orderSections(doc, profile, edit.order);
      const parts = edit.key.split(":");
      if (parts.length === 1) {
        if (!sectionOf(edit.key)) fail(`No section ${edit.key}.`);
        const ids = edit.order.map((k) => k.split(":").pop() ?? k);
        return cvEdit.orderEntries(doc, profile, edit.key, ids);
      }
      const { section, entry } = entryOf(edit.key);
      const ids = edit.order.map((k) => k.split(":").pop() ?? k);
      return cvEdit.orderBullets(doc, profile, section, entry, ids);
    }
    default:
      return fail(`"${edit.op}" is for letters, not CVs.`);
  }
}

const quote = (s: string, n = 60) =>
  s.length > n ? `${s.slice(0, n - 1)}…` : s;

/** What the person reads in the list of changes. */
function describe(
  doc: Doc,
  edit: Edit,
  source: Source,
  lang: Lang,
): { label: string; before: string } {
  if (edit.op === "set_lang") {
    const targetName = langName(edit.lang, uiLang());
    return {
      label: t("ai.switchTheDocumentTo", { targetName }),
      before: "",
    };
  }
  if (doc.kind === "letter") {
    const names: Record<string, string> = {
      recipient: t("ai.recipient"),
      subject: t("ai.subject2"),
      greeting: t("ai.greeting"),
      closing: t("ai.closing"),
      headline: t("ai.headline"),
    };
    if (edit.op === "add_paragraph")
      return { label: t("ai.newParagraph"), before: "" };
    if (edit.op === "reorder")
      return {
        label: t("ai.orderOfTheParagraphs"),
        before: "",
      };
    const index = doc.paragraphs.findIndex(
      (p) => `p:${p.id}` === ("key" in edit ? edit.key : ""),
    );
    const before =
      "key" in edit ? (letterText(doc, edit.key, source) ?? "") : "";
    if (edit.op === "remove_paragraph")
      return {
        label: t("ai.removeParagraph", { value: index + 1 }),
        before,
      };
    return {
      label:
        index >= 0
          ? t("ai.paragraph", { value: index + 1 })
          : (names[edit.key] ?? edit.key),
      before,
    };
  }
  const view = cvView(doc, source, lang);
  const profile = profileOf(doc, source);
  const { section, entry } =
    "key" in edit ? splitKey(edit.key) : { section: "", entry: "" };
  const profileSection = profile.sections.find((s) => s.id === section);
  const sectionTitle =
    (fieldByKey(view, `title:${section}`)?.value ?? section) || section;
  const entryTitle = (() => {
    if (!entry || !profileSection) return "";
    if (profileSection.kind === "entries") {
      const e = profileSection.entries.find((x) => x.id === entry);
      return (
        fieldByKey(view, `${section}:${entry}:title`)?.value ??
        (e ? tr(e.title, lang) : "")
      );
    }
    if (profileSection.kind === "skills") {
      const g = profileSection.groups.find((x) => x.id === entry);
      return g ? tr(g.name, lang) : "";
    }
    return "";
  })();
  const where = entryTitle ? quote(entryTitle, 40) : sectionTitle;
  switch (edit.op) {
    case "set_text": {
      const field = fieldByKey(view, edit.key);
      const name =
        edit.key === "headline"
          ? t("ai.headline")
          : edit.key === "summary"
            ? t("ai.summary")
            : edit.key.startsWith("title:")
              ? t("ai.sectionTitle")
              : /:b:/.test(edit.key)
                ? t("ai.point")
                : edit.key.endsWith(":text")
                  ? sectionTitle
                  : ((
                      {
                        title: t("ai.title"),
                        subtitle: t("ai.organisation"),
                        note: t("ai.detail"),
                        summary: t("common.description"),
                        tags: t("common.tools"),
                        name: t("ai.group"),
                        items: t("preset.skills.groupItems"),
                      } as Record<string, string>
                    )[splitKey(edit.key).field] ?? t("ai.text"));
      return {
        label:
          entryTitle && !edit.key.startsWith("title:")
            ? `${name} · ${where}`
            : name,
        before: field?.value ?? "",
      };
    }
    case "add_bullet":
      return {
        label: `${t("ai.newPoint")} · ${where}`,
        before: "",
      };
    case "remove_bullet":
      return {
        label: `${t("ai.removeAPoint")} · ${where}`,
        before: fieldByKey(view, edit.key)?.value ?? "",
      };
    case "show":
      return { label: `${t("ai.show")} · ${where}`, before: "" };
    case "hide":
      return { label: `${t("ai.hide")} · ${where}`, before: "" };
    case "reorder":
      return {
        label:
          edit.key === "sections"
            ? t("ai.orderOfTheSections")
            : `${t("ai.newOrder")} · ${where}`,
        before: "",
      };
    default:
      return { label: edit.op, before: "" };
  }
}

const fold = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");

/** Every word of the profile (both languages), the document and the offer. */
export function corpusOf(...texts: unknown[]) {
  const words = new Set<string>();
  const walk = (value: unknown): void => {
    if (typeof value === "string") {
      for (const w of fold(value).split(/[^a-z0-9+#.%-]+/))
        if (w) words.add(w.replace(/[.-]+$/, ""));
    } else if (Array.isArray(value)) value.forEach(walk);
    else if (value && typeof value === "object")
      Object.values(value).forEach(walk);
  };
  texts.forEach(walk);
  return words;
}

/**
 * Figures and names that appear nowhere in the profile, the document or the
 * offer: new skills, tools, numbers or claims for the person to check.
 */
export function newTerms(value: string, corpus: Set<string>) {
  const found = new Set<string>();
  const tokens = value.match(/[\p{L}\p{N}][\p{L}\p{N}+#.%/-]*/gu) ?? [];
  let offset = 0;
  for (const token of tokens) {
    const at = value.indexOf(token, offset);
    offset = at + token.length;
    const sentenceStart = at === 0 || /[.!?:]\s*$/.test(value.slice(0, at));
    const notable =
      /\d/.test(token) ||
      /[+#]/.test(token) ||
      /^\p{Lu}{2,}/u.test(token) ||
      /\p{Ll}\p{Lu}/u.test(token) ||
      (/^\p{Lu}/u.test(token) && !sentenceStart);
    if (!notable) continue;
    const word = fold(token).replace(/[.-]+$/, "");
    if (!corpus.has(word)) found.add(token.replace(/[.,;:]+$/, ""));
  }
  return [...found];
}

export interface Batch {
  proposals: Proposal[];
  /** Changes that could not be used, with why (sent back to the assistant). */
  errors: string[];
}

/**
 * Check a batch of changes against the document and turn them into
 * proposals. Changes are checked in order, each on the result of the ones
 * before, as the person will see them.
 */
export function propose(
  doc: Doc,
  raw: unknown[],
  context: Source & { corpus: Set<string>; source: string },
): Batch {
  const proposals: Proposal[] = [];
  const errors: string[] = [];
  let current = doc;
  let lang = doc.lang;
  raw.forEach((value, index) => {
    const parsed = editSchema.safeParse(value);
    if (!parsed.success) {
      errors.push(
        `#${index + 1}: ${parsed.error.issues[0]?.message ?? "invalid"} (${JSON.stringify(value).slice(0, 120)})`,
      );
      return;
    }
    const edit = parsed.data;
    const id =
      edit.op === "add_paragraph"
        ? newId()
        : edit.op === "add_bullet"
          ? `x-${newId()}`
          : undefined;
    try {
      const { label, before } = describe(current, edit, context, lang);
      const next = applyEdit(current, edit, context, { lang, newId: id });
      const after = "text" in edit ? edit.text : "";
      proposals.push({
        id: newId(),
        edit,
        lang,
        label,
        before,
        after,
        block:
          edit.op === "set_lang"
            ? "header"
            : edit.op === "add_paragraph"
              ? `p:${id}`
              : edit.op === "reorder" && edit.key === "sections"
                ? null
                : "key" in edit
                  ? blockOf(edit.key)
                  : null,
        unknown: after ? newTerms(after, context.corpus) : [],
        newId: id,
        source: context.source,
      });
      current = next;
      if (edit.op === "set_lang") lang = edit.lang;
    } catch (error) {
      if (!(error instanceof EditError)) throw error;
      errors.push(
        `#${index + 1} (${edit.op} ${"key" in edit ? edit.key : ""}): ${error.message}`,
      );
    }
  });
  return { proposals, errors };
}

/** The document with every pending proposal applied: what the page previews. */
export function preview(doc: Doc, proposals: Proposal[], source: Source): Doc {
  let current = doc;
  for (const p of proposals) {
    try {
      current = applyEdit(current, p.edit, source, {
        lang: p.lang,
        newId: p.newId,
      });
    } catch {
      // A proposal that no longer fits is left out of the preview.
    }
  }
  return current;
}

/** Apply one accepted proposal; null when it no longer fits the document. */
export function accept(
  doc: Doc,
  proposal: Proposal,
  source: Source,
): Doc | null {
  try {
    return applyEdit(doc, proposal.edit, source, {
      lang: proposal.lang,
      newId: proposal.newId,
    });
  } catch (error) {
    if (error instanceof EditError) return null;
    throw error;
  }
}

function corpusFor(
  doc: Doc,
  application: Application | null,
  store: Pick<Store, "profile" | "photoSha" | "snapshots" | "settings">,
) {
  return corpusOf(
    docProfile(doc, store).profile,
    doc,
    application?.company,
    application?.position,
    application?.location,
  );
}

/** Restore local-only placeholders inside proposed letter edits before diffing/applying. */
function restoreEditPlaceholders(
  rawEdits: unknown[],
  doc: Doc,
  application: Application | null,
  store: Pick<Store, "profile">,
) {
  if (doc.kind !== "letter") return rawEdits;
  return rawEdits.map((item) => {
    if (!item || typeof item !== "object") return item;
    const obj = item as Record<string, unknown>;
    if (typeof obj.text !== "string" || !obj.text.includes("{{")) return item;
    return {
      ...obj,
      text: restorePlaceholders(obj.text, store, application, doc.lang),
    };
  });
}

/**
 * The assistant's changes (15 at most), checked against the document with
 * the pending proposals applied.
 */
export function proposeBatch(
  doc: Doc,
  pending: Proposal[],
  edits: unknown[],
  application: Application | null,
  source: string,
  store: Pick<
    Store,
    "profile" | "photoSha" | "snapshots" | "settings"
  > = getStore(),
) {
  const context: Source = {
    profile: store.profile,
    photoSha: store.photoSha,
    snapshots: store.snapshots,
    settings: store.settings,
  };
  const cleaned = restoreEditPlaceholders(
    edits.slice(0, 15),
    doc,
    application,
    store,
  );
  return propose(preview(doc, pending, context), cleaned, {
    ...context,
    corpus: corpusFor(doc, application, store),
    source,
  });
}

/** The keys of a bullet, for the outline. */
export { bulletKey };
