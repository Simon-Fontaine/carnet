/**
 * Words of the interface for the model's values, and their colours. Labels
 * follow the interface language via getters backed by `src/locales/*.json`.
 */
import type { Tone } from "~/components/ui";
import { type StringKey, t, tIn, type UiLang, uiLang } from "~/i18n";
import {
  type ActivityKind,
  type ApplicationKind,
  type ChannelId,
  channelIds,
  type EventKind,
  type ShownStatus,
  type Status,
} from "./types";

interface StatusInfo {
  label: string;
  tone: Tone;
  hint: string;
}

const statusSpec: Record<
  ShownStatus,
  { label: StringKey; tone: Tone; hint: StringKey }
> = {
  preparing: {
    label: "vocab.status.preparing.label",
    tone: "amber",
    hint: "vocab.status.preparing.hint",
  },
  sent: {
    label: "vocab.status.sent.label",
    tone: "blue",
    hint: "vocab.status.sent.hint",
  },
  in_process: {
    label: "vocab.status.in_process.label",
    tone: "violet",
    hint: "vocab.status.in_process.hint",
  },
  on_hold: {
    label: "vocab.status.on_hold.label",
    tone: "amber",
    hint: "vocab.status.on_hold.hint",
  },
  offer: {
    label: "vocab.status.offer.label",
    tone: "green",
    hint: "vocab.status.offer.hint",
  },
  rejected: {
    label: "vocab.status.rejected.label",
    tone: "red",
    hint: "vocab.status.rejected.hint",
  },
  no_response: {
    label: "vocab.status.no_response.label",
    tone: "grey",
    hint: "vocab.status.no_response.hint",
  },
  withdrawn: {
    label: "vocab.status.withdrawn.label",
    tone: "grey",
    hint: "vocab.status.withdrawn.hint",
  },
  undelivered: {
    label: "vocab.status.undelivered.label",
    tone: "red",
    hint: "vocab.status.undelivered.hint",
  },
};

export const statusInfo: Record<ShownStatus, StatusInfo> = Object.fromEntries(
  (Object.keys(statusSpec) as ShownStatus[]).map((key) => {
    const spec = statusSpec[key];
    return [
      key,
      {
        get label() {
          return t(spec.label);
        },
        tone: spec.tone,
        get hint() {
          return t(spec.hint);
        },
      },
    ];
  }),
) as Record<ShownStatus, StatusInfo>;

export const statusLabel = (status: ShownStatus, lang: UiLang = uiLang()) =>
  tIn(lang, statusSpec[status].label);

const kindSpec: Record<
  ApplicationKind,
  { label: StringKey; short: StringKey }
> = {
  offer: { label: "vocab.kind.offer.label", short: "vocab.kind.offer.short" },
  spontaneous: {
    label: "vocab.kind.spontaneous.label",
    short: "vocab.kind.spontaneous.short",
  },
  agency: {
    label: "vocab.kind.agency.label",
    short: "vocab.kind.agency.short",
  },
};

export const kindInfo: Record<
  ApplicationKind,
  { label: string; short: string }
> = Object.fromEntries(
  (Object.keys(kindSpec) as ApplicationKind[]).map((key) => {
    const spec = kindSpec[key];
    return [
      key,
      {
        get label() {
          return t(spec.label);
        },
        get short() {
          return t(spec.short);
        },
      },
    ];
  }),
) as Record<ApplicationKind, { label: string; short: string }>;

export const kindLabel = (kind: ApplicationKind, lang: UiLang = uiLang()) =>
  tIn(lang, kindSpec[kind].label);

interface EventInfo {
  label: string;
  tone: Tone;
  placeholder: string;
  status?: Status;
  scheduled?: boolean;
}

const eventSpec: Record<
  EventKind,
  {
    label: StringKey;
    tone: Tone;
    placeholder: StringKey;
    status?: Status;
    scheduled?: boolean;
  }
> = {
  acknowledged: {
    label: "vocab.event.acknowledged.label",
    tone: "grey",
    placeholder: "vocab.event.acknowledged.placeholder",
  },
  reply: {
    label: "vocab.event.reply.label",
    tone: "blue",
    placeholder: "vocab.event.reply.placeholder",
  },
  invitation: {
    label: "vocab.event.invitation.label",
    tone: "violet",
    placeholder: "vocab.event.invitation.placeholder",
    status: "in_process",
    scheduled: true,
  },
  interview: {
    label: "vocab.event.interview.label",
    tone: "violet",
    placeholder: "vocab.event.interview.placeholder",
    status: "in_process",
    scheduled: true,
  },
  test: {
    label: "vocab.event.test.label",
    tone: "violet",
    placeholder: "vocab.event.test.placeholder",
    status: "in_process",
    scheduled: true,
  },
  followup: {
    label: "vocab.event.followup.label",
    tone: "grey",
    placeholder: "vocab.event.followup.placeholder",
  },
  message: {
    label: "vocab.event.message.label",
    tone: "grey",
    placeholder: "vocab.event.message.placeholder",
  },
  rejection: {
    label: "vocab.event.rejection.label",
    tone: "red",
    placeholder: "vocab.event.rejection.placeholder",
    status: "rejected",
  },
  offer: {
    label: "vocab.event.offer.label",
    tone: "green",
    placeholder: "vocab.event.offer.placeholder",
    status: "offer",
  },
  undelivered: {
    label: "vocab.event.undelivered.label",
    tone: "red",
    placeholder: "vocab.event.undelivered.placeholder",
    status: "undelivered",
  },
  note: {
    label: "vocab.event.note.label",
    tone: "grey",
    placeholder: "vocab.event.note.placeholder",
  },
};

export const eventInfo: Record<EventKind, EventInfo> = Object.fromEntries(
  (Object.keys(eventSpec) as EventKind[]).map((key) => {
    const spec = eventSpec[key];
    return [
      key,
      {
        get label() {
          return t(spec.label);
        },
        tone: spec.tone,
        get placeholder() {
          return t(spec.placeholder);
        },
        ...(spec.status && { status: spec.status }),
        ...(spec.scheduled && { scheduled: spec.scheduled }),
      },
    ];
  }),
) as Record<EventKind, EventInfo>;

export const eventLabel = (kind: EventKind, lang: UiLang = uiLang()) =>
  tIn(lang, eventSpec[kind].label);

const activitySpec: Record<ActivityKind, { label: StringKey; tone: Tone }> = {
  appointment: { label: "vocab.activity.appointment", tone: "blue" },
  session: { label: "vocab.activity.session", tone: "violet" },
  test: { label: "vocab.activity.test", tone: "violet" },
  training: { label: "vocab.activity.training", tone: "green" },
  contact: { label: "vocab.activity.contact", tone: "amber" },
  event: { label: "vocab.activity.event", tone: "amber" },
  admin: { label: "vocab.activity.admin", tone: "grey" },
  other: { label: "vocab.activity.other", tone: "grey" },
};

export const activityInfo: Record<ActivityKind, { label: string; tone: Tone }> =
  Object.fromEntries(
    (Object.keys(activitySpec) as ActivityKind[]).map((key) => {
      const spec = activitySpec[key];
      return [
        key,
        {
          get label() {
            return t(spec.label);
          },
          tone: spec.tone,
        },
      ];
    }),
  ) as Record<ActivityKind, { label: string; tone: Tone }>;

export const activityLabel = (kind: ActivityKind, lang: UiLang = uiLang()) =>
  tIn(lang, activitySpec[kind].label);

/**
 * The ways an application is sent: canonical slugs stored in data, rendered
 * in the interface (or report/AI) language by `channelLabel`.
 */
export const channels: readonly string[] = channelIds;

const channelKeys: Record<ChannelId, StringKey> = {
  company_site: "vocab.channel.company_site",
  careers_portal: "vocab.channel.careers_portal",
  linkedin: "vocab.channel.linkedin",
  indeed: "vocab.channel.indeed",
  job_board: "vocab.channel.job_board",
  employment_service: "vocab.channel.employment_service",
  email: "vocab.channel.email",
  temping_agency: "vocab.channel.temping_agency",
  agency_site: "vocab.channel.agency_site",
  in_person: "vocab.channel.in_person",
  other: "vocab.channel.other",
};

export function channelLabel(value: string, lang: UiLang = uiLang()): string {
  const key = channelKeys[value as ChannelId];
  return key ? tIn(lang, key) : value;
}
