/**
 * Tier B — Create document proposal (new CV or cover letter, optionally linked
 * to an application or branched from an existing document).
 */
import { LANG_CODE_RE } from "@carnet/core/text";
import { z } from "zod";
import { t } from "~/i18n";
import { createCv, createLetter, deleteDoc, saveDoc } from "~/lib/actions";
import { getStore, newId } from "~/lib/store";
import type { Doc, LetterDoc, Store } from "~/lib/types";
import { restorePlaceholders } from "../privacy";
import { describeZodError, reasonField } from "./shared";

export const createDocSchema = z.object({
  kind: z.enum(["cv", "letter"]),
  title: z.string().min(1).max(120),
  lang: z.string().regex(LANG_CODE_RE),
  applicationId: z.string().max(64).optional(),
  fromDocumentId: z.string().max(64).optional(),
  subject: z.string().max(240).optional(),
  greeting: z.string().max(160).optional(),
  paragraphs: z.array(z.string().min(1).max(4000)).max(8).optional(),
  closing: z.string().max(200).optional(),
  reason: reasonField,
});

export type CreateDocSpec = z.infer<typeof createDocSchema>;

export interface CreateDocProposal {
  id: string;
  spec: CreateDocSpec;
  label: string;
  applicationName?: string;
  reason: string;
}

export function validateCreateDoc(
  input: unknown,
  store: Store,
  callId: string,
): { proposal?: CreateDocProposal; error?: string } {
  const parsed = createDocSchema.safeParse(input);
  if (!parsed.success) {
    return {
      error: `Invalid create_document arguments: ${describeZodError(parsed.error)}`,
    };
  }
  const spec = { ...parsed.data, title: parsed.data.title.trim() };
  if (!spec.title) {
    return { error: "Invalid create_document arguments: title is empty." };
  }
  const app = spec.applicationId
    ? store.applications.find((a) => a.id === spec.applicationId)
    : undefined;
  if (spec.applicationId && !app) {
    return { error: `No application "${spec.applicationId}".` };
  }
  if (
    spec.fromDocumentId &&
    !store.documents.some(
      (d) => d.id === spec.fromDocumentId && d.kind === spec.kind,
    )
  ) {
    return { error: `No ${spec.kind} document "${spec.fromDocumentId}".` };
  }
  return {
    proposal: {
      id: `${callId}-doc`,
      spec,
      label: spec.title,
      applicationName: app?.company,
      reason: spec.reason?.trim() ?? "",
    },
  };
}

function safeDeleteDoc(id: string) {
  try {
    deleteDoc(id);
  } catch {
    // Already deleted by the user.
  }
}

export function applyCreateDoc(proposal: CreateDocProposal): {
  doc: Doc;
  undo: () => void;
} {
  const store = getStore();
  const s = proposal.spec;
  const app = s.applicationId
    ? (store.applications.find((a) => a.id === s.applicationId) ?? null)
    : null;
  const restore = (text: string) =>
    restorePlaceholders(text, store, app, s.lang);
  const title = restore(s.title).trim();

  if (s.kind === "cv") {
    const docId = createCv({
      fromId: s.fromDocumentId ?? null,
      applicationId: s.applicationId ?? null,
      lang: s.lang,
      title,
    });
    const doc = getStore().documents.find((d) => d.id === docId);
    if (!doc) throw new Error(t("ai.action.notFound"));
    return { doc, undo: () => safeDeleteDoc(docId) };
  }

  // Pass title straight to createLetter so saveDoc's title lock never discards it.
  const letterId = createLetter({
    fromId: s.fromDocumentId ?? null,
    applicationId: s.applicationId ?? null,
    lang: s.lang,
    title,
  });
  const created = getStore().documents.find((d) => d.id === letterId);
  if (created?.kind !== "letter") throw new Error(t("ai.action.notFound"));

  const subject = s.subject?.trim();
  const greeting = s.greeting?.trim();
  const closing = s.closing?.trim();
  const patched: LetterDoc = {
    ...created,
    ...(subject ? { subject: restore(subject) } : {}),
    ...(greeting ? { greeting: restore(greeting) } : {}),
    ...(closing ? { closing: restore(closing) } : {}),
    ...(s.paragraphs?.length
      ? {
          paragraphs: s.paragraphs.map((text) => ({
            id: newId(),
            text: restore(text),
          })),
        }
      : {}),
  };
  saveDoc(patched);
  const saved = getStore().documents.find((d) => d.id === letterId) ?? patched;
  return { doc: saved, undo: () => safeDeleteDoc(saved.id) };
}
