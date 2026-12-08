/**
 * Tier B — Proposed edits to the master profile (strictly non-PII career
 * content). Validated against the profile corpus for hallucination checks and
 * applied only when accepted, with Undo.
 */
import {
  type Entry,
  newId as newProfileId,
  type Profile,
  type ProfileText,
  profileLanguages,
} from "@carnet/core/profile";
import { LANG_CODE_RE, langName, tr, withLang } from "@carnet/core/text";
import { z } from "zod";
import { t, uiLang } from "~/i18n";
import { editProfile, saveProfile } from "~/lib/actions";
import { getStore } from "~/lib/store";
import type { Lang, Store } from "~/lib/types";
import { corpusOf, newTerms } from "../edits";
import { describeZodError, reasonField } from "./shared";

const profilePeriodSchema = z.object({
  start: z.string().regex(/^\d{4}(-(0[1-9]|1[0-2]))?$/),
  end: z
    .union([
      z.literal("present"),
      z.string().regex(/^\d{4}(-(0[1-9]|1[0-2]))?$/),
    ])
    .optional(),
});

export const profileEditSchema = z.discriminatedUnion("op", [
  z.object({
    op: z.literal("set_headline"),
    lang: z.string().regex(LANG_CODE_RE),
    text: z.string().min(1).max(200),
    reason: reasonField,
  }),
  z.object({
    op: z.literal("set_summary"),
    lang: z.string().regex(LANG_CODE_RE),
    text: z.string().min(1).max(2500),
    reason: reasonField,
  }),
  z.object({
    op: z.literal("set_entry_text"),
    sectionId: z.string().min(1).max(64),
    entryId: z.string().min(1).max(64),
    field: z.enum(["title", "subtitle", "note", "summary"]),
    lang: z.string().regex(LANG_CODE_RE),
    text: z.string().max(2500),
    reason: reasonField,
  }),
  z.object({
    op: z.literal("set_entry_tags"),
    sectionId: z.string().min(1).max(64),
    entryId: z.string().min(1).max(64),
    tags: z.array(z.string().min(1).max(40)).max(20),
    lang: z.string().regex(LANG_CODE_RE).optional(),
    reason: reasonField,
  }),
  z.object({
    op: z.literal("add_entry"),
    sectionId: z.string().min(1).max(64),
    lang: z.string().regex(LANG_CODE_RE),
    title: z.string().min(1).max(200),
    subtitle: z.string().max(200).optional(),
    note: z.string().max(200).optional(),
    summary: z.string().max(1500).optional(),
    period: profilePeriodSchema.optional(),
    tags: z.array(z.string().max(40)).max(20).optional(),
    highlights: z.array(z.string().min(1).max(500)).max(10).optional(),
    reason: reasonField,
  }),
  z.object({
    op: z.literal("add_highlight"),
    sectionId: z.string().min(1).max(64),
    entryId: z.string().min(1).max(64),
    lang: z.string().regex(LANG_CODE_RE),
    text: z.string().min(1).max(500),
    reason: reasonField,
  }),
  z.object({
    op: z.literal("update_highlight"),
    sectionId: z.string().min(1).max(64),
    entryId: z.string().min(1).max(64),
    highlightId: z.string().min(1).max(64),
    lang: z.string().regex(LANG_CODE_RE),
    text: z.string().min(1).max(500),
    reason: reasonField,
  }),
  z.object({
    op: z.literal("remove_highlight"),
    sectionId: z.string().min(1).max(64),
    entryId: z.string().min(1).max(64),
    highlightId: z.string().min(1).max(64),
    lang: z.string().regex(LANG_CODE_RE).optional(),
    reason: reasonField,
  }),
  z.object({
    op: z.literal("set_skill_group"),
    sectionId: z.string().min(1).max(64),
    groupId: z.string().min(1).max(64).optional(),
    lang: z.string().regex(LANG_CODE_RE),
    name: z.string().min(1).max(120),
    items: z.array(z.string().min(1).max(120)).min(1).max(30),
    reason: reasonField,
  }),
  z.object({
    op: z.literal("set_section_text"),
    sectionId: z.string().min(1).max(64),
    lang: z.string().regex(LANG_CODE_RE),
    text: z.string().min(1).max(2500),
    reason: reasonField,
  }),
]);

export type ProfileEdit = z.infer<typeof profileEditSchema>;

export interface ProfileProposal {
  id: string;
  edit: ProfileEdit;
  label: string;
  before: string;
  after: string;
  unknown: string[];
  reason: string;
}

export function validateProfileBatch(
  input: unknown,
  store: Store,
  said: string,
  prefix: string,
): { proposals: ProfileProposal[]; errors: string[] } {
  const raw =
    input &&
    typeof input === "object" &&
    Array.isArray((input as { edits?: unknown }).edits)
      ? (input as { edits: unknown[] }).edits.slice(0, 10)
      : null;
  if (!raw || raw.length === 0) {
    return {
      proposals: [],
      errors: ['Expected {"edits": [ ... ]} with at least one profile edit.'],
    };
  }

  const profile = store.profile;
  const corpus = corpusOf(profile, said);
  const proposals: ProfileProposal[] = [];
  const errors: string[] = [];

  raw.forEach((item, index) => {
    const parsed = profileEditSchema.safeParse(item);
    if (!parsed.success) {
      errors.push(
        `Profile edit #${index + 1}: ${describeZodError(parsed.error)}`,
      );
      return;
    }
    const edit = parsed.data;
    const id = `${prefix}-${index}`;
    const reason = edit.reason?.trim() ?? "";
    const langTag = edit.lang ? langName(edit.lang, uiLang()) : "";

    switch (edit.op) {
      case "set_headline": {
        const before = tr(profile.headline, edit.lang);
        proposals.push({
          id,
          edit,
          label: `${t("profile.headline")} (${langTag})`,
          before,
          after: edit.text,
          unknown: newTerms(edit.text, corpus),
          reason,
        });
        break;
      }
      case "set_summary": {
        const before = tr(profile.summary, edit.lang);
        proposals.push({
          id,
          edit,
          label: `${t("profile.summary")} (${langTag})`,
          before,
          after: edit.text,
          unknown: newTerms(edit.text, corpus),
          reason,
        });
        break;
      }
      case "set_entry_text": {
        const sec = profile.sections.find((s) => s.id === edit.sectionId);
        if (sec?.kind !== "entries") {
          errors.push(`No entries section "${edit.sectionId}".`);
          return;
        }
        const entry = sec.entries.find((e) => e.id === edit.entryId);
        if (!entry) {
          errors.push(`No entry "${edit.entryId}" in "${edit.sectionId}".`);
          return;
        }
        const before = tr(entry[edit.field], edit.lang);
        proposals.push({
          id,
          edit,
          label: `${tr(entry.title, edit.lang) || edit.entryId} · ${edit.field} (${langTag})`,
          before,
          after: edit.text,
          unknown: newTerms(edit.text, corpus),
          reason,
        });
        break;
      }
      case "set_entry_tags": {
        const sec = profile.sections.find((s) => s.id === edit.sectionId);
        const entry =
          sec?.kind === "entries"
            ? sec.entries.find((e) => e.id === edit.entryId)
            : undefined;
        if (!entry) {
          errors.push(`No entry "${edit.entryId}" in "${edit.sectionId}".`);
          return;
        }
        const before = (entry.tags ?? []).join(", ");
        const after = edit.tags.join(", ");
        proposals.push({
          id,
          edit,
          label: `${tr(entry.title, uiLang()) || edit.entryId} · ${t("profile.toolsAndTechnologies")}`,
          before,
          after,
          unknown: newTerms(after, corpus),
          reason,
        });
        break;
      }
      case "add_entry": {
        const sec = profile.sections.find((s) => s.id === edit.sectionId);
        if (sec?.kind !== "entries") {
          errors.push(`No entries section "${edit.sectionId}".`);
          return;
        }
        const after = [
          edit.title,
          edit.subtitle,
          edit.summary,
          ...(edit.highlights ?? []),
        ]
          .filter(Boolean)
          .join("\n");
        proposals.push({
          id,
          edit,
          label: t("ai.profile.addEntry", {
            section: tr(sec.title, uiLang()),
            lang: langTag,
          }),
          before: "",
          after,
          unknown: newTerms(after, corpus),
          reason,
        });
        break;
      }
      case "add_highlight": {
        const sec = profile.sections.find((s) => s.id === edit.sectionId);
        const entry =
          sec?.kind === "entries"
            ? sec.entries.find((e) => e.id === edit.entryId)
            : undefined;
        if (!entry) {
          errors.push(`No entry "${edit.entryId}" in "${edit.sectionId}".`);
          return;
        }
        proposals.push({
          id,
          edit,
          label: `${tr(entry.title, edit.lang) || edit.entryId} · + (${langTag})`,
          before: "",
          after: edit.text,
          unknown: newTerms(edit.text, corpus),
          reason,
        });
        break;
      }
      case "update_highlight": {
        const sec = profile.sections.find((s) => s.id === edit.sectionId);
        const entry =
          sec?.kind === "entries"
            ? sec.entries.find((e) => e.id === edit.entryId)
            : undefined;
        const hl = entry?.highlights?.find((h) => h.id === edit.highlightId);
        if (!entry || !hl) {
          errors.push(`No highlight "${edit.highlightId}".`);
          return;
        }
        const before = tr(hl.text, edit.lang);
        proposals.push({
          id,
          edit,
          label: `${tr(entry.title, edit.lang) || edit.entryId} (${langTag})`,
          before,
          after: edit.text,
          unknown: newTerms(edit.text, corpus),
          reason,
        });
        break;
      }
      case "remove_highlight": {
        const sec = profile.sections.find((s) => s.id === edit.sectionId);
        const entry =
          sec?.kind === "entries"
            ? sec.entries.find((e) => e.id === edit.entryId)
            : undefined;
        const hl = entry?.highlights?.find((h) => h.id === edit.highlightId);
        if (!entry || !hl) {
          errors.push(`No highlight "${edit.highlightId}".`);
          return;
        }
        const before = tr(hl.text, edit.lang ?? uiLang());
        proposals.push({
          id,
          edit,
          label: `${tr(entry.title, uiLang()) || edit.entryId} · ${t("ai.removeAPoint")}`,
          before,
          after: "",
          unknown: [],
          reason,
        });
        break;
      }
      case "set_skill_group": {
        const sec = profile.sections.find((s) => s.id === edit.sectionId);
        if (sec?.kind !== "skills") {
          errors.push(`No skills section "${edit.sectionId}".`);
          return;
        }
        const existing = edit.groupId
          ? sec.groups.find((g) => g.id === edit.groupId)
          : undefined;
        const before = existing
          ? `${tr(existing.name, edit.lang)}: ${existing.items.map((i) => tr(i, edit.lang)).join(", ")}`
          : "";
        const after = `${edit.name}: ${edit.items.join(", ")}`;
        proposals.push({
          id,
          edit,
          label: `${tr(sec.title, uiLang())} · ${edit.name} (${langTag})`,
          before,
          after,
          unknown: newTerms(after, corpus),
          reason,
        });
        break;
      }
      case "set_section_text": {
        const sec = profile.sections.find((s) => s.id === edit.sectionId);
        if (sec?.kind !== "text") {
          errors.push(`No text section "${edit.sectionId}".`);
          return;
        }
        const before = tr(sec.text, edit.lang);
        proposals.push({
          id,
          edit,
          label: `${tr(sec.title, uiLang())} (${langTag})`,
          before,
          after: edit.text,
          unknown: newTerms(edit.text, corpus),
          reason,
        });
        break;
      }
    }
  });

  return { proposals, errors };
}

function ensureProfileLang(profile: Profile, lang: Lang) {
  const langs = profileLanguages(profile);
  if (!langs.includes(lang)) {
    profile.languages = [...langs, lang];
  }
}

export function applyProfileProposal(proposal: ProfileProposal): {
  undo: () => void;
} {
  const before = structuredClone(getStore().profile);
  const edit = proposal.edit;
  const res = editProfile((profile) => {
    const langs = profileLanguages(profile);
    if (edit.lang) ensureProfileLang(profile, edit.lang);
    switch (edit.op) {
      case "set_headline":
        profile.headline = withLang(
          profile.headline,
          edit.lang,
          edit.text,
          langs,
        );
        break;
      case "set_summary":
        profile.summary = withLang(
          profile.summary,
          edit.lang,
          edit.text,
          langs,
        );
        break;
      case "set_entry_text": {
        const sec = profile.sections.find((s) => s.id === edit.sectionId);
        const entry =
          sec?.kind === "entries"
            ? sec.entries.find((e) => e.id === edit.entryId)
            : undefined;
        if (!entry) return;
        const next = withLang(entry[edit.field], edit.lang, edit.text, langs);
        if (edit.field === "title") entry.title = next;
        else entry[edit.field] = next;
        break;
      }
      case "set_entry_tags": {
        const sec = profile.sections.find((s) => s.id === edit.sectionId);
        const entry =
          sec?.kind === "entries"
            ? sec.entries.find((e) => e.id === edit.entryId)
            : undefined;
        if (!entry) return;
        entry.tags = edit.tags.length ? edit.tags : undefined;
        break;
      }
      case "add_entry": {
        const sec = profile.sections.find((s) => s.id === edit.sectionId);
        if (sec?.kind !== "entries") return;
        const entry: Entry = {
          id: newProfileId(sec.entries.map((e) => e.id)),
          title: { [edit.lang]: edit.title },
          ...(edit.subtitle && { subtitle: { [edit.lang]: edit.subtitle } }),
          ...(edit.note && { note: { [edit.lang]: edit.note } }),
          ...(edit.summary && { summary: { [edit.lang]: edit.summary } }),
          ...(edit.period && { period: edit.period }),
          ...(edit.tags?.length && { tags: edit.tags }),
          ...(edit.highlights?.length && {
            highlights: edit.highlights.map((text) => ({
              id: newProfileId(),
              text: { [edit.lang]: text },
            })),
          }),
        };
        sec.entries.unshift(entry);
        break;
      }
      case "add_highlight": {
        const sec = profile.sections.find((s) => s.id === edit.sectionId);
        const entry =
          sec?.kind === "entries"
            ? sec.entries.find((e) => e.id === edit.entryId)
            : undefined;
        if (!entry) return;
        entry.highlights ??= [];
        entry.highlights.push({
          id: newProfileId(entry.highlights.map((h) => h.id)),
          text: { [edit.lang]: edit.text },
        });
        break;
      }
      case "update_highlight": {
        const sec = profile.sections.find((s) => s.id === edit.sectionId);
        const entry =
          sec?.kind === "entries"
            ? sec.entries.find((e) => e.id === edit.entryId)
            : undefined;
        const hl = entry?.highlights?.find((h) => h.id === edit.highlightId);
        if (!hl) return;
        hl.text = withLang(hl.text, edit.lang, edit.text, langs);
        break;
      }
      case "remove_highlight": {
        const sec = profile.sections.find((s) => s.id === edit.sectionId);
        const entry =
          sec?.kind === "entries"
            ? sec.entries.find((e) => e.id === edit.entryId)
            : undefined;
        if (!entry?.highlights) return;
        entry.highlights = entry.highlights.filter(
          (h) => h.id !== edit.highlightId,
        );
        if (!entry.highlights.length) delete entry.highlights;
        break;
      }
      case "set_skill_group": {
        const sec = profile.sections.find((s) => s.id === edit.sectionId);
        if (sec?.kind !== "skills") return;
        const existing = edit.groupId
          ? sec.groups.find((g) => g.id === edit.groupId)
          : undefined;
        const nextItems: ProfileText[] = edit.items.map((text, idx) =>
          existing?.items[idx]
            ? withLang(existing.items[idx], edit.lang, text, langs)
            : { [edit.lang]: text },
        );
        if (existing) {
          existing.name = withLang(existing.name, edit.lang, edit.name, langs);
          existing.items = nextItems;
        } else {
          sec.groups.push({
            id: newProfileId(sec.groups.map((g) => g.id)),
            name: { [edit.lang]: edit.name },
            items: nextItems,
          });
        }
        break;
      }
      case "set_section_text": {
        const sec = profile.sections.find((s) => s.id === edit.sectionId);
        if (sec?.kind !== "text") return;
        sec.text = withLang(sec.text, edit.lang, edit.text, langs);
        break;
      }
    }
  });
  if (!res.ok) throw new Error(res.issue);
  return {
    undo: () => saveProfile(before),
  };
}
