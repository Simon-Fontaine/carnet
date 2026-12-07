/** Provider JSON schemas for all Tier B proposal tools. */
import { editJsonSchema } from "../edits";
import { readToolSpecs } from "./read";
import { aiEditableStatuses, type ToolSpec } from "./shared";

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
