/**
 * Two-tier tool registry for the unified Carnet AI assistant.
 *
 * - Tier A (read tools): non-terminal, executed locally through the privacy
 *   firewall (`privacy.ts`), results fed straight back to the model.
 * - Tier B (proposal tools): terminal, validated with Zod, NEVER mutating
 *   state silently. Every proposal renders as a Review Card where the person
 *   accepts or refuses, with Undo on every accepted change.
 *
 * Strictly excluded: any `delete_*` tool and `markSent` (freezing PDFs and
 * marking an application sent remain manual actions).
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
import {
  addEvent,
  createActivity,
  createApplication,
  createCv,
  createLetter,
  deleteActivity,
  deleteApplication,
  deleteDoc,
  deleteEvent,
  editProfile,
  saveDoc,
  saveOffer,
  saveProfile,
  setNextStep,
  setStatus,
  updateActivity,
  updateApplication,
  updateEvent,
} from "~/lib/actions";
import { docProfile } from "~/lib/docs";
import { getStore, newId, now } from "~/lib/store";
import {
  activityKinds,
  applicationKinds,
  type Doc,
  eventKinds,
  type Lang,
  type LetterDoc,
  type OfferSummary,
  type Status,
  type Store,
} from "~/lib/types";
import { activityInfo, eventInfo, statusInfo } from "~/lib/vocab";
import {
  activitiesList,
  applicationDetail,
  cvState,
  letterState,
  profileStructured,
} from "./context";
import { corpusOf, editJsonSchema, newTerms } from "./edits";
import type { ToolCall, ToolResult } from "./llm";
import { buildScrubber, restorePlaceholders } from "./privacy";

export interface ToolSpec {
  name: string;
  description: string;
  schema: Record<string, unknown>;
}

// ---------------------------------------------------------------------------
// Tier A — Non-terminal on-demand read tools
// ---------------------------------------------------------------------------

const READ_NAMES = new Set([
  "get_application",
  "get_document",
  "get_profile",
  "list_activities",
]);

export const isReadTool = (name: string) => READ_NAMES.has(name);

export const readToolSpecs: ToolSpec[] = [
  {
    name: "get_application",
    description:
      "Read full details of one application (events, description, offer summary, linked documents). Never returns private notes or contact person.",
    schema: {
      type: "object",
      properties: {
        id: { type: "string", description: "The application id in brackets." },
      },
      required: ["id"],
    },
  },
  {
    name: "get_document",
    description:
      "Read the full sanitized text and stable keys of any CV or cover letter in Carnet.",
    schema: {
      type: "object",
      properties: {
        id: { type: "string", description: "The document id in brackets." },
      },
      required: ["id"],
    },
  },
  {
    name: "get_profile",
    description:
      "Read the person's sanitized career profile with stable section, entry, highlight and skill-group ids (never name, contact details or photo).",
    schema: {
      type: "object",
      properties: {
        sectionId: {
          type: "string",
          description:
            "Optional section id to read only one section. Omit for the full profile.",
        },
      },
    },
  },
  {
    name: "list_activities",
    description:
      "List the person's job-search activities (appointments, training, sessions, fairs) with their ids, excluding private places.",
    schema: {
      type: "object",
      properties: {
        days: {
          type: "number",
          description:
            "How many days back to list (default 90; pass 0 for all activities).",
        },
      },
    },
  },
];

export function runReadTool(call: ToolCall, store: Store): ToolResult {
  const input =
    call.input && typeof call.input === "object"
      ? (call.input as Record<string, unknown>)
      : {};
  const scrubber = buildScrubber(store);

  if (call.name === "get_application") {
    const id = typeof input.id === "string" ? input.id.trim() : "";
    const app = store.applications.find((a) => a.id === id);
    if (!app)
      return {
        callId: call.id,
        name: call.name,
        isError: true,
        content: `No application with id "${id}".`,
      };
    return {
      callId: call.id,
      name: call.name,
      content: JSON.stringify(applicationDetail(store, app, scrubber)),
    };
  }

  if (call.name === "get_document") {
    const id = typeof input.id === "string" ? input.id.trim() : "";
    const doc = store.documents.find((d) => d.id === id);
    if (!doc)
      return {
        callId: call.id,
        name: call.name,
        isError: true,
        content: `No document with id "${id}".`,
      };
    const profile = docProfile(doc, store).profile;
    const app = doc.applicationId
      ? (store.applications.find((a) => a.id === doc.applicationId) ?? null)
      : null;
    const state =
      doc.kind === "cv"
        ? cvState(doc, profile, scrubber)
        : letterState(doc, profile, app, scrubber);
    return {
      callId: call.id,
      name: call.name,
      content: JSON.stringify({
        ...state,
        readOnly: Boolean(doc.sentAt),
        applicationId: doc.applicationId,
      }),
    };
  }

  if (call.name === "get_profile") {
    const sectionId =
      typeof input.sectionId === "string" && input.sectionId.trim()
        ? input.sectionId.trim()
        : undefined;
    if (sectionId && !store.profile.sections.some((s) => s.id === sectionId)) {
      return {
        callId: call.id,
        name: call.name,
        isError: true,
        content: `No profile section with id "${sectionId}".`,
      };
    }
    return {
      callId: call.id,
      name: call.name,
      content: JSON.stringify(
        profileStructured(store.profile, scrubber, sectionId),
      ),
    };
  }

  if (call.name === "list_activities") {
    const days =
      typeof input.days === "number" && Number.isFinite(input.days)
        ? Math.max(0, Math.floor(input.days))
        : 90;
    return {
      callId: call.id,
      name: call.name,
      content: JSON.stringify(activitiesList(store, scrubber, days)),
    };
  }

  return {
    callId: call.id,
    name: call.name,
    isError: true,
    content: `Unknown read tool ${call.name}.`,
  };
}

// ---------------------------------------------------------------------------
// Tier B — Terminal proposal tools (Review Cards, never silent mutations)
// ---------------------------------------------------------------------------

const reasonField = z.string().max(400).optional();
const dateStr = z.string().regex(/^\d{4}(-\d{2}(-\d{2})?)?$/);
const timeStr = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/)
  .optional();

/** Manual statuses the AI may propose (excludes "sent" — marking sent stays manual). */
const aiEditableStatuses = [
  "preparing",
  "in_process",
  "on_hold",
  "offer",
  "rejected",
  "withdrawn",
  "undelivered",
] as const;

export const appActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("create_application"),
    company: z.string().min(1).max(120),
    position: z.string().max(160).default(""),
    kind: z.enum(applicationKinds).default("offer"),
    location: z.string().max(120).optional(),
    channel: z.string().max(80).optional(),
    offerUrl: z.string().max(500).optional(),
    description: z.string().max(2000).optional(),
    lang: z.string().regex(LANG_CODE_RE).optional(),
    next: z
      .object({ date: dateStr, note: z.string().max(200).default("") })
      .optional(),
    reason: reasonField,
  }),
  z.object({
    action: z.literal("update_application"),
    applicationId: z.string().min(1).max(64),
    company: z.string().min(1).max(120).optional(),
    position: z.string().max(160).optional(),
    location: z.string().max(120).optional(),
    channel: z.string().max(80).optional(),
    offerUrl: z.string().max(500).optional(),
    description: z.string().max(2000).optional(),
    lang: z.string().regex(LANG_CODE_RE).optional(),
    status: z.enum(aiEditableStatuses).optional(),
    next: z
      .object({ date: dateStr, note: z.string().max(200).default("") })
      .nullable()
      .optional(),
    reason: reasonField,
  }),
  z.object({
    action: z.literal("add_event"),
    applicationId: z.string().min(1).max(64),
    kind: z.enum(eventKinds),
    date: dateStr,
    time: timeStr,
    note: z.string().max(500).default(""),
    reason: reasonField,
  }),
  z.object({
    action: z.literal("update_event"),
    applicationId: z.string().min(1).max(64),
    eventId: z.string().min(1).max(64),
    kind: z.enum(eventKinds).optional(),
    date: dateStr.optional(),
    time: timeStr,
    note: z.string().max(500).optional(),
    reason: reasonField,
  }),
  z.object({
    action: z.literal("save_offer"),
    applicationId: z.string().min(1).max(64),
    missions: z.array(z.string().max(300)).max(8).default([]),
    requirements: z.array(z.string().max(300)).max(10).default([]),
    keywords: z.array(z.string().max(80)).max(15).default([]),
    language: z.string().max(20).default(""),
    contract: z.string().max(120).default(""),
    source: z.enum(["url", "text"]).default("text"),
    reason: reasonField,
  }),
  z.object({
    action: z.literal("create_activity"),
    date: dateStr,
    time: timeStr,
    kind: z.enum(activityKinds).default("other"),
    organisation: z.string().max(120).default(""),
    title: z.string().min(1).max(160),
    detail: z.string().max(2000).default(""),
    outcome: z.string().max(500).default(""),
    reason: reasonField,
  }),
  z.object({
    action: z.literal("update_activity"),
    activityId: z.string().min(1).max(64),
    date: dateStr.optional(),
    time: timeStr,
    kind: z.enum(activityKinds).optional(),
    organisation: z.string().max(120).optional(),
    title: z.string().min(1).max(160).optional(),
    detail: z.string().max(2000).optional(),
    outcome: z.string().max(500).optional(),
    reason: reasonField,
  }),
]);

export type AppAction = z.infer<typeof appActionSchema>;

export interface ActionProposal {
  id: string;
  action: AppAction;
  label: string;
  summary: string;
  /** Preview of a derived status transition (e.g. adding an interview → In progress). */
  statusTransition?: { from: Status; to: Status };
  /** Whether the Review Card should offer local-only private inputs before accepting. */
  localFields?: ("contact" | "notes" | "place")[];
  reason: string;
}

export interface LocalActionOverrides {
  contact?: string;
  notes?: string;
  place?: string;
}

function describeZodError(error: z.ZodError): string {
  const issue = error.issues[0];
  if (!issue) return "invalid";
  const path = issue.path.length ? `${issue.path.join(".")}: ` : "";
  return `${path}${issue.message}`;
}

export function validateActionBatch(
  input: unknown,
  store: Store,
  prefix: string,
): { proposals: ActionProposal[]; errors: string[] } {
  const raw =
    input &&
    typeof input === "object" &&
    Array.isArray((input as { actions?: unknown }).actions)
      ? (input as { actions: unknown[] }).actions.slice(0, 10)
      : null;
  if (!raw || raw.length === 0) {
    return {
      proposals: [],
      errors: ['Expected {"actions": [ ... ]} with at least one action.'],
    };
  }
  const proposals: ActionProposal[] = [];
  const errors: string[] = [];

  raw.forEach((item, index) => {
    const parsed = appActionSchema.safeParse(item);
    if (!parsed.success) {
      errors.push(`Action #${index + 1}: ${describeZodError(parsed.error)}`);
      return;
    }
    const action = parsed.data;
    const id = `${prefix}-${index}`;
    const reason = action.reason?.trim() ?? "";

    switch (action.action) {
      case "create_application": {
        proposals.push({
          id,
          action,
          label: t("ai.action.createApplication", {
            company: action.company,
          }),
          summary: [action.position, action.location]
            .filter(Boolean)
            .join(" · "),
          localFields: ["contact", "notes"],
          reason,
        });
        break;
      }
      case "update_application": {
        const app = store.applications.find(
          (a) => a.id === action.applicationId,
        );
        if (!app) {
          errors.push(`No application "${action.applicationId}".`);
          return;
        }
        const changes: string[] = [];
        if (action.company) changes.push(action.company);
        if (action.position) changes.push(action.position);
        if (action.status && action.status !== app.status)
          changes.push(statusInfo[action.status].label);
        if (action.next !== undefined)
          changes.push(
            action.next
              ? `${action.next.date}${action.next.note ? ` · ${action.next.note}` : ""}`
              : t("ai.action.clearNextStep"),
          );
        if (action.location !== undefined) changes.push(action.location);
        if (action.description !== undefined)
          changes.push(t("common.description"));
        proposals.push({
          id,
          action,
          label: t("ai.action.updateApplication", { company: app.company }),
          summary: changes.filter(Boolean).join(" · "),
          statusTransition:
            action.status && action.status !== app.status
              ? { from: app.status, to: action.status }
              : undefined,
          reason,
        });
        break;
      }
      case "add_event": {
        const app = store.applications.find(
          (a) => a.id === action.applicationId,
        );
        if (!app) {
          errors.push(`No application "${action.applicationId}".`);
          return;
        }
        const derived = eventInfo[action.kind].status;
        proposals.push({
          id,
          action,
          label: t("ai.action.addEvent", {
            kind: eventInfo[action.kind].label,
            company: app.company,
          }),
          summary: [
            [action.date, action.time].filter(Boolean).join(" "),
            action.note,
          ]
            .filter(Boolean)
            .join(" · "),
          statusTransition:
            derived && derived !== app.status
              ? { from: app.status, to: derived }
              : undefined,
          localFields: ["place"],
          reason,
        });
        break;
      }
      case "update_event": {
        const app = store.applications.find(
          (a) => a.id === action.applicationId,
        );
        const ev = app?.events.find((e) => e.id === action.eventId);
        if (!app || !ev) {
          errors.push(
            `No event "${action.eventId}" on application "${action.applicationId}".`,
          );
          return;
        }
        proposals.push({
          id,
          action,
          label: t("ai.action.updateEvent", { company: app.company }),
          summary: [action.date ?? ev.date, action.note ?? ev.note]
            .filter(Boolean)
            .join(" · "),
          localFields: ["place"],
          reason,
        });
        break;
      }
      case "save_offer": {
        const app = store.applications.find(
          (a) => a.id === action.applicationId,
        );
        if (!app) {
          errors.push(`No application "${action.applicationId}".`);
          return;
        }
        if (
          !action.missions.length &&
          !action.requirements.length &&
          !action.keywords.length
        ) {
          errors.push(
            "Offer summary has no missions, requirements or keywords.",
          );
          return;
        }
        proposals.push({
          id,
          action,
          label: t("ai.action.saveOffer", { company: app.company }),
          summary: [action.contract, action.keywords.slice(0, 5).join(", ")]
            .filter(Boolean)
            .join(" · "),
          reason,
        });
        break;
      }
      case "create_activity": {
        proposals.push({
          id,
          action,
          label: t("ai.action.createActivity", { title: action.title }),
          summary: [
            [action.date, action.time].filter(Boolean).join(" "),
            activityInfo[action.kind].label,
            action.organisation,
          ]
            .filter(Boolean)
            .join(" · "),
          localFields: ["place"],
          reason,
        });
        break;
      }
      case "update_activity": {
        const act = store.activities.find((a) => a.id === action.activityId);
        if (!act) {
          errors.push(`No activity "${action.activityId}".`);
          return;
        }
        proposals.push({
          id,
          action,
          label: t("ai.action.updateActivity", { title: act.title }),
          summary: [
            action.outcome || action.detail || action.title || act.title,
          ]
            .filter(Boolean)
            .join(" · "),
          localFields: ["place"],
          reason,
        });
        break;
      }
    }
  });

  return { proposals, errors };
}

export function applyActionProposal(
  proposal: ActionProposal,
  overrides: LocalActionOverrides = {},
): { undo: () => void; navigateTo?: string } {
  const store = getStore();
  const a = proposal.action;
  switch (a.action) {
    case "create_application": {
      const createdId = createApplication({
        company: a.company,
        position: a.position,
        kind: a.kind,
        location: a.location ?? "",
        channel: a.channel ?? "",
        offerUrl: a.offerUrl ?? "",
        description: a.description ?? "",
        lang: a.lang ?? uiLang(),
        contact: overrides.contact?.trim() ?? "",
      });
      if (overrides.notes?.trim()) {
        updateApplication(createdId, { notes: overrides.notes.trim() });
      }
      if (a.next) {
        setNextStep(createdId, { date: a.next.date, note: a.next.note });
      }
      return {
        undo: () => {
          deleteApplication(createdId);
        },
        navigateTo: `/applications/${createdId}`,
      };
    }
    case "update_application": {
      const before = structuredClone(
        store.applications.find((x) => x.id === a.applicationId),
      );
      if (!before) throw new Error(t("ai.action.notFound"));
      const {
        action: _action,
        applicationId,
        status,
        next,
        reason: _reason,
        ...patch
      } = a;
      if (Object.keys(patch).length > 0) {
        updateApplication(applicationId, patch);
      }
      if (status) setStatus(applicationId, status);
      if (next !== undefined) setNextStep(applicationId, next);
      return {
        undo: () => {
          updateApplication(applicationId, {
            company: before.company,
            position: before.position,
            location: before.location,
            channel: before.channel,
            offerUrl: before.offerUrl,
            description: before.description,
            lang: before.lang,
          });
          setStatus(applicationId, before.status);
          setNextStep(applicationId, before.next);
        },
        navigateTo: `/applications/${applicationId}`,
      };
    }
    case "add_event": {
      const beforeApp = store.applications.find(
        (x) => x.id === a.applicationId,
      );
      if (!beforeApp) throw new Error(t("ai.action.notFound"));
      const prevStatus = beforeApp.status;
      const beforeIds = new Set(beforeApp.events.map((e) => e.id));
      addEvent(a.applicationId, {
        kind: a.kind,
        date: a.date,
        time: a.time ?? "",
        place: overrides.place?.trim() ?? "",
        note: a.note,
      });
      const addedId = getStore()
        .applications.find((x) => x.id === a.applicationId)
        ?.events.find((e) => !beforeIds.has(e.id))?.id;
      return {
        undo: () => {
          if (addedId) deleteEvent(a.applicationId, addedId);
          setStatus(a.applicationId, prevStatus);
        },
        navigateTo: `/applications/${a.applicationId}`,
      };
    }
    case "update_event": {
      const app = store.applications.find((x) => x.id === a.applicationId);
      const before = structuredClone(
        app?.events.find((e) => e.id === a.eventId),
      );
      if (!app || !before) throw new Error(t("ai.action.notFound"));
      updateEvent(a.applicationId, a.eventId, {
        ...(a.kind !== undefined && { kind: a.kind }),
        ...(a.date !== undefined && { date: a.date }),
        ...(a.time !== undefined && { time: a.time }),
        ...(a.note !== undefined && { note: a.note }),
        ...(overrides.place?.trim() && { place: overrides.place.trim() }),
      });
      return {
        undo: () => {
          updateEvent(a.applicationId, a.eventId, {
            kind: before.kind,
            date: before.date,
            time: before.time,
            place: before.place,
            note: before.note,
          });
        },
        navigateTo: `/applications/${a.applicationId}`,
      };
    }
    case "save_offer": {
      const app = store.applications.find((x) => x.id === a.applicationId);
      if (!app) throw new Error(t("ai.action.notFound"));
      const before = structuredClone(app.offer);
      const summary: OfferSummary = {
        missions: a.missions,
        requirements: a.requirements,
        keywords: a.keywords,
        language: a.language,
        contract: a.contract,
        source: a.source,
        savedAt: now(),
      };
      saveOffer(a.applicationId, summary);
      return {
        undo: () => saveOffer(a.applicationId, before),
        navigateTo: `/applications/${a.applicationId}`,
      };
    }
    case "create_activity": {
      const createdId = createActivity({
        date: a.date,
        time: a.time ?? "",
        kind: a.kind,
        organisation: a.organisation,
        title: a.title,
        place: overrides.place?.trim() ?? "",
        detail: a.detail,
        outcome: a.outcome,
      });
      return {
        undo: () => {
          deleteActivity(createdId);
        },
        navigateTo: `/activities#${createdId}`,
      };
    }
    case "update_activity": {
      const before = structuredClone(
        store.activities.find((x) => x.id === a.activityId),
      );
      if (!before) throw new Error(t("ai.action.notFound"));
      updateActivity(a.activityId, {
        ...(a.date !== undefined && { date: a.date }),
        ...(a.time !== undefined && { time: a.time }),
        ...(a.kind !== undefined && { kind: a.kind }),
        ...(a.organisation !== undefined && { organisation: a.organisation }),
        ...(a.title !== undefined && { title: a.title }),
        ...(a.detail !== undefined && { detail: a.detail }),
        ...(a.outcome !== undefined && { outcome: a.outcome }),
        ...(overrides.place?.trim() && { place: overrides.place.trim() }),
      });
      return {
        undo: () => {
          updateActivity(a.activityId, {
            date: before.date,
            time: before.time,
            kind: before.kind,
            organisation: before.organisation,
            title: before.title,
            place: before.place,
            detail: before.detail,
            outcome: before.outcome,
          });
        },
        navigateTo: `/activities#${a.activityId}`,
      };
    }
  }
}

// ---------------------------------------------------------------------------
// Tier B — Profile edits (strictly non-PII career content)
// ---------------------------------------------------------------------------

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

// ---------------------------------------------------------------------------
// Tier B — Create document proposal
// ---------------------------------------------------------------------------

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
  const spec = parsed.data;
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

export function applyCreateDoc(proposal: CreateDocProposal): {
  doc: Doc;
  undo: () => void;
} {
  const store = getStore();
  const s = proposal.spec;
  const app = s.applicationId
    ? (store.applications.find((a) => a.id === s.applicationId) ?? null)
    : null;
  if (s.kind === "cv") {
    const docId = createCv({
      fromId: s.fromDocumentId ?? null,
      applicationId: s.applicationId ?? null,
      lang: s.lang,
      title: s.title,
    });
    const doc = getStore().documents.find((d) => d.id === docId);
    if (!doc) throw new Error(t("ai.action.notFound"));
    return { doc, undo: () => void deleteDoc(docId) };
  }
  const letterId = createLetter({
    fromId: s.fromDocumentId ?? null,
    applicationId: s.applicationId ?? null,
    lang: s.lang,
  });
  const created = getStore().documents.find((d) => d.id === letterId);
  if (created?.kind !== "letter") throw new Error(t("ai.action.notFound"));
  const restore = (text: string) =>
    restorePlaceholders(text, store, app, s.lang);
  const patched: LetterDoc = {
    ...created,
    title: s.title,
    ...(s.subject !== undefined && { subject: restore(s.subject) }),
    ...(s.greeting !== undefined && { greeting: restore(s.greeting) }),
    ...(s.closing !== undefined && { closing: restore(s.closing) }),
    ...(s.paragraphs?.length && {
      paragraphs: s.paragraphs.map((text) => ({
        id: newId(),
        text: restore(text),
      })),
    }),
  };
  saveDoc(patched);
  return { doc: patched, undo: () => void deleteDoc(patched.id) };
}

// ---------------------------------------------------------------------------
// Provider JSON schemas for all Tier B proposal tools
// ---------------------------------------------------------------------------

export const proposeEditsSpec: ToolSpec = {
  name: "propose_edits",
  description:
    "Propose edits to a draft CV or cover letter. Inside the editor, changes appear in blue on the page; outside the editor, pass documentId to propose edits in a review card. Never mutates until accepted.",
  schema: {
    type: "object",
    properties: {
      documentId: {
        type: "string",
        description:
          "Optional draft document id when editing a document other than the one currently open in the editor.",
      },
      edits: {
        type: "array",
        items: editJsonSchema,
        description: "The changes, in the order they apply (at most 15).",
      },
    },
    required: ["edits"],
  },
};

export const createDocumentSpec: ToolSpec = {
  name: "create_document",
  description:
    "Propose creating a new CV or cover letter (optionally linked to an application or branched from an existing document). Shown in a review card before anything is created.",
  schema: {
    type: "object",
    properties: {
      kind: { type: "string", enum: ["cv", "letter"] },
      title: { type: "string", description: "Short document title." },
      lang: {
        type: "string",
        description: 'Document language code, e.g. "fr", "en", "nl", "de".',
      },
      applicationId: {
        type: "string",
        description: "Optional application id to link this document to.",
      },
      fromDocumentId: {
        type: "string",
        description:
          "Optional existing document id of the same kind to copy from.",
      },
      subject: { type: "string", description: "Letter only: initial subject." },
      greeting: {
        type: "string",
        description:
          "Letter only: initial greeting (use {{contact}} if referring to the recruiter).",
      },
      paragraphs: {
        type: "array",
        items: { type: "string" },
        description: "Letter only: initial body paragraphs (plain text).",
      },
      closing: { type: "string", description: "Letter only: initial closing." },
      reason: { type: "string", description: "Short reason for the person." },
    },
    required: ["kind", "title", "lang"],
  },
};

export const proposeActionsSpec: ToolSpec = {
  name: "propose_actions",
  description:
    "Propose constructive changes to applications, timeline events, job-offer summaries, or job-search activities. Each item is shown in a review card for the person to accept or refuse. Never deletes anything and never marks an application sent.",
  schema: {
    type: "object",
    properties: {
      actions: {
        type: "array",
        description: "At most 10 proposed actions.",
        items: {
          type: "object",
          properties: {
            action: {
              type: "string",
              enum: [
                "create_application",
                "update_application",
                "add_event",
                "update_event",
                "save_offer",
                "create_activity",
                "update_activity",
              ],
            },
            applicationId: { type: "string" },
            eventId: { type: "string" },
            activityId: { type: "string" },
            company: { type: "string" },
            position: { type: "string" },
            kind: {
              type: "string",
              description:
                "Application kind (offer/spontaneous/agency), event kind (acknowledged/reply/invitation/interview/test/followup/message/rejection/offer/undelivered/note), or activity kind (appointment/session/test/training/contact/event/admin/other).",
            },
            location: { type: "string" },
            channel: { type: "string" },
            offerUrl: { type: "string" },
            description: { type: "string" },
            lang: { type: "string" },
            status: { type: "string", enum: aiEditableStatuses },
            next: {
              type: "object",
              description:
                'Next step { "date": "YYYY-MM-DD", "note": "..." }, or null to clear.',
              properties: {
                date: { type: "string" },
                note: { type: "string" },
              },
            },
            date: { type: "string", description: "YYYY-MM-DD (or YYYY-MM)." },
            time: { type: "string", description: "Optional HH:MM." },
            note: { type: "string" },
            organisation: { type: "string" },
            title: { type: "string" },
            detail: { type: "string" },
            outcome: { type: "string" },
            missions: { type: "array", items: { type: "string" } },
            requirements: { type: "array", items: { type: "string" } },
            keywords: { type: "array", items: { type: "string" } },
            language: { type: "string" },
            contract: { type: "string" },
            source: { type: "string", enum: ["url", "text"] },
            reason: { type: "string" },
          },
          required: ["action"],
        },
      },
    },
    required: ["actions"],
  },
};

export const proposeProfileEditsSpec: ToolSpec = {
  name: "propose_profile_edits",
  description:
    "Propose targeted, language-aware updates to the person's master profile (headline, summary, entry texts, entry tool/technology tags, highlights, skill groups, text sections). Call get_profile first for exact sectionId, entryId, highlightId and groupId values. Never touches name, contact details or photo. Shown in a review card before saving.",
  schema: {
    type: "object",
    properties: {
      edits: {
        type: "array",
        description:
          "At most 10 profile edits. Required fields per op: set_headline {lang, text}; set_summary {lang, text}; set_entry_text {sectionId, entryId, field, lang, text}; set_entry_tags {sectionId, entryId, tags}; add_entry {sectionId, lang, title, ...}; add_highlight {sectionId, entryId, lang, text}; update_highlight {sectionId, entryId, highlightId, lang, text}; remove_highlight {sectionId, entryId, highlightId}; set_skill_group {sectionId, groupId?, lang, name, items}; set_section_text {sectionId, lang, text}.",
        items: {
          type: "object",
          properties: {
            op: {
              type: "string",
              enum: [
                "set_headline",
                "set_summary",
                "set_entry_text",
                "set_entry_tags",
                "add_entry",
                "add_highlight",
                "update_highlight",
                "remove_highlight",
                "set_skill_group",
                "set_section_text",
              ],
            },
            lang: {
              type: "string",
              description:
                'Language code, e.g. "fr", "en", "nl", "de". Required for text ops; omit for set_entry_tags / remove_highlight.',
            },
            sectionId: {
              type: "string",
              description: "Profile section id from get_profile.",
            },
            entryId: {
              type: "string",
              description: "Entry id inside sectionId from get_profile.",
            },
            highlightId: {
              type: "string",
              description:
                "Highlight/bullet id inside entryId from get_profile (for update_highlight / remove_highlight).",
            },
            groupId: {
              type: "string",
              description:
                "Skill group id from get_profile (omit to add a new skill group).",
            },
            field: {
              type: "string",
              enum: ["title", "subtitle", "note", "summary"],
              description:
                "For set_entry_text only (use set_entry_tags for tags).",
            },
            text: { type: "string" },
            title: { type: "string" },
            subtitle: { type: "string" },
            note: { type: "string" },
            summary: { type: "string" },
            period: {
              type: "object",
              properties: {
                start: { type: "string" },
                end: { type: "string" },
              },
            },
            tags: {
              type: "array",
              items: { type: "string" },
              description:
                "Full replacement list of tools/technologies on the entry (for set_entry_tags or add_entry).",
            },
            highlights: { type: "array", items: { type: "string" } },
            name: { type: "string" },
            items: { type: "array", items: { type: "string" } },
            reason: { type: "string" },
          },
          required: ["op"],
        },
      },
    },
    required: ["edits"],
  },
};

export const draftMessageSpec: ToolSpec = {
  name: "draft_message",
  description:
    "Show a message for the person to send (an e-mail, follow-up, or LinkedIn message) in a card they can copy, open in their e-mail app, or log as a follow-up.",
  schema: {
    type: "object",
    properties: {
      application: {
        type: "string",
        description:
          'The id in brackets of the application the message is about, or "".',
      },
      subject: {
        type: "string",
        description: 'The e-mail\'s subject, or "" for a message without one.',
      },
      body: {
        type: "string",
        description:
          "The message in plain text, paragraphs separated by a blank line, signed {{name}} on its own last line.",
      },
    },
    required: ["application", "subject", "body"],
  },
};

export const unifiedToolSpecs: ToolSpec[] = [
  ...readToolSpecs,
  proposeEditsSpec,
  createDocumentSpec,
  proposeActionsSpec,
  proposeProfileEditsSpec,
  draftMessageSpec,
];
