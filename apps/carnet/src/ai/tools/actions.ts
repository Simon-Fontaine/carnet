/**
 * Tier B — Proposed application, timeline event, offer summary, and activity
 * actions. Validated with Zod and applied only when confirmed, with Undo.
 */
import { LANG_CODE_RE } from "@carnet/core/text";
import { z } from "zod";
import { t, uiLang } from "~/i18n";
import {
  addEvent,
  createActivity,
  createApplication,
  deleteActivity,
  deleteApplication,
  deleteEvent,
  saveOffer,
  setNextStep,
  setStatus,
  updateActivity,
  updateApplication,
  updateEvent,
} from "~/lib/actions";
import { getStore, now } from "~/lib/store";
import {
  activityKinds,
  applicationKinds,
  eventKinds,
  type OfferSummary,
  type Status,
  type Store,
} from "~/lib/types";
import { activityInfo, eventInfo, statusInfo } from "~/lib/vocab";
import {
  aiEditableStatuses,
  dateStr,
  describeZodError,
  reasonField,
  timeStr,
} from "./shared";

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

function safely(fn: () => void) {
  try {
    fn();
  } catch {
    // Record was already removed or modified elsewhere.
  }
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
        undo: () => safely(() => deleteApplication(createdId)),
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
        undo: () =>
          safely(() => {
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
          }),
        navigateTo: `/applications/${applicationId}`,
      };
    }
    case "add_event": {
      const beforeApp = store.applications.find(
        (x) => x.id === a.applicationId,
      );
      if (!beforeApp) throw new Error(t("ai.action.notFound"));
      const prevStatus = beforeApp.status;
      const prevAppliedOn = beforeApp.appliedOn;
      const prevNext = beforeApp.next ? structuredClone(beforeApp.next) : null;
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
        undo: () =>
          safely(() => {
            if (addedId) deleteEvent(a.applicationId, addedId);
            setStatus(a.applicationId, prevStatus);
            updateApplication(a.applicationId, { appliedOn: prevAppliedOn });
            setNextStep(a.applicationId, prevNext);
          }),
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
        undo: () =>
          safely(() => {
            updateEvent(a.applicationId, a.eventId, {
              kind: before.kind,
              date: before.date,
              time: before.time,
              place: before.place,
              note: before.note,
            });
          }),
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
        undo: () => safely(() => saveOffer(a.applicationId, before)),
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
        undo: () => safely(() => deleteActivity(createdId)),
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
        undo: () =>
          safely(() => {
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
          }),
        navigateTo: `/activities#${a.activityId}`,
      };
    }
  }
}
