/**
 * Tier A — Non-terminal on-demand read tools, executed locally through the
 * privacy firewall and fed straight back to the model.
 */
import { docProfile } from "~/lib/docs";
import type { Store } from "~/lib/types";
import {
  activitiesList,
  applicationDetail,
  cvState,
  letterState,
  profileStructured,
} from "../context";
import type { ToolCall, ToolResult } from "../llm";
import { buildScrubber } from "../privacy";
import type { ToolSpec } from "./shared";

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
