/**
 * Words of the interface for the model's values, and their colours. Labels
 * follow the interface language (they are getters over French/English pairs).
 */
import type { Tone } from "~/components/ui";
import { t, type UiLang, uiLang } from "~/i18n";
import {
  type ActivityKind,
  type ApplicationKind,
  type ChannelId,
  channelIds,
  type EventKind,
  type ShownStatus,
  type Status,
} from "./types";

type Bi = readonly [fr: string, en: string];

const PAIRS = Symbol("pairs");

/** An object whose [fr, en] pairs read in the interface language. */
function bi<T>(spec: Record<string, unknown>): T {
  const out: Record<string | symbol, unknown> = { [PAIRS]: spec };
  for (const [key, value] of Object.entries(spec)) {
    if (Array.isArray(value) && value.length === 2)
      Object.defineProperty(out, key, {
        get: () => t((value as unknown as Bi)[0], (value as unknown as Bi)[1]),
        enumerable: true,
      });
    else out[key] = value;
  }
  return out as T;
}

/** A label in a given language, whatever the interface's (the report's own). */
export function labelIn<T extends object>(
  info: T,
  key: keyof T & string,
  lang: UiLang,
): string {
  const pair = (info as Record<symbol, Record<string, unknown>>)[PAIRS]?.[key];
  return Array.isArray(pair) ? pair[lang === "en" ? 1 : 0] : String(info[key]);
}

interface StatusInfo {
  label: string;
  tone: Tone;
  hint: string;
}

export const statusInfo: Record<ShownStatus, StatusInfo> = {
  preparing: bi({
    label: ["En préparation", "Preparing"],
    tone: "amber",
    hint: ["Pas encore envoyée", "Not sent yet"],
  }),
  sent: bi({
    label: ["Envoyée", "Sent"],
    tone: "blue",
    hint: ["En attente d'une réponse", "Waiting for an answer"],
  }),
  in_process: bi({
    label: ["En cours", "In progress"],
    tone: "violet",
    hint: ["Test ou entretien en cours", "Test or interview under way"],
  }),
  on_hold: bi({
    label: ["En suspens", "On hold"],
    tone: "amber",
    hint: ["À recontacter plus tard", "To contact again later"],
  }),
  offer: bi({
    label: ["Offre reçue", "Offer received"],
    tone: "green",
    hint: ["Une proposition d'emploi", "A job offer"],
  }),
  rejected: bi({
    label: ["Refusée", "Rejected"],
    tone: "red",
    hint: ["Réponse négative", "A negative answer"],
  }),
  no_response: bi({
    label: ["Sans réponse", "No response"],
    tone: "grey",
    hint: [
      "Pas de réponse dans le délai fixé dans Réglages",
      "No answer within the delay set in Settings",
    ],
  }),
  withdrawn: bi({
    label: ["Abandonnée", "Withdrawn"],
    tone: "grey",
    hint: ["Je ne donne pas suite", "I am not pursuing it"],
  }),
  undelivered: bi({
    label: ["Non transmise", "Not delivered"],
    tone: "red",
    hint: ["Erreur technique à l'envoi", "A technical error when sending"],
  }),
};

export const kindInfo: Record<
  ApplicationKind,
  { label: string; short: string }
> = {
  offer: bi({
    label: ["Réponse à une offre", "Reply to a job offer"],
    short: ["Offre", "Offer"],
  }),
  spontaneous: bi({
    label: ["Candidature spontanée", "Speculative application"],
    short: ["Spontanée", "Speculative"],
  }),
  agency: bi({
    label: ["Agence d'intérim", "Temping agency"],
    short: ["Intérim", "Agency"],
  }),
};

interface EventInfo {
  label: string;
  tone: Tone;
  placeholder: string;
  status?: Status;
  scheduled?: boolean;
}

export const eventInfo: Record<EventKind, EventInfo> = {
  acknowledged: bi({
    label: ["Accusé de réception", "Acknowledgement"],
    tone: "grey",
    placeholder: [
      "Accusé de réception par e-mail",
      "Receipt confirmed by e-mail",
    ],
  }),
  reply: bi({
    label: ["Réponse", "Reply"],
    tone: "blue",
    placeholder: [
      "Pas de poste pour l'instant, rappel en janvier",
      "No opening for now, call back in January",
    ],
  }),
  invitation: bi({
    label: ["Invitation", "Invitation"],
    tone: "violet",
    placeholder: ["Invitation à un entretien RH", "Invited to an HR interview"],
    status: "in_process",
  }),
  interview: bi({
    label: ["Entretien", "Interview"],
    tone: "violet",
    placeholder: [
      "Entretien RH en visio, 30 min",
      "HR video interview, 30 min",
    ],
    status: "in_process",
    scheduled: true,
  }),
  test: bi({
    label: ["Test", "Test"],
    tone: "violet",
    placeholder: [
      "Test technique en ligne réussi",
      "Online technical test passed",
    ],
    status: "in_process",
    scheduled: true,
  }),
  followup: bi({
    label: ["Relance", "Follow-up"],
    tone: "grey",
    placeholder: ["Relance par e-mail", "Follow-up by e-mail"],
  }),
  message: bi({
    label: ["Échange", "Message"],
    tone: "grey",
    placeholder: [
      "Disponibilités envoyées pour l'entretien",
      "Sent my availability for the interview",
    ],
  }),
  rejection: bi({
    label: ["Refus", "Rejection"],
    tone: "red",
    placeholder: [
      "Refus après l'entretien final",
      "Rejected after the final interview",
    ],
    status: "rejected",
  }),
  offer: bi({
    label: ["Offre d'emploi", "Job offer"],
    tone: "green",
    placeholder: [
      "Offre reçue : CDI, début en janvier",
      "Offer received: permanent contract, starting in January",
    ],
    status: "offer",
  }),
  undelivered: bi({
    label: ["Non remise", "Not delivered"],
    tone: "red",
    placeholder: ["E-mail non remis", "E-mail bounced"],
    status: "undelivered",
  }),
  note: bi({
    label: ["Note", "Note"],
    tone: "grey",
    placeholder: [
      "Candidature toujours active sur le portail",
      "Application still active on the portal",
    ],
  }),
};

export const activityInfo: Record<ActivityKind, { label: string; tone: Tone }> =
  {
    appointment: bi({ label: ["Rendez-vous", "Appointment"], tone: "blue" }),
    session: bi({
      label: ["Séance d'information", "Information session"],
      tone: "violet",
    }),
    test: bi({
      label: ["Test ou évaluation", "Test or assessment"],
      tone: "violet",
    }),
    training: bi({ label: ["Formation", "Training"], tone: "green" }),
    contact: bi({
      label: ["Contact recruteur", "Recruiter contact"],
      tone: "amber",
    }),
    event: bi({
      label: ["Salon, événement", "Job fair, event"],
      tone: "amber",
    }),
    admin: bi({
      label: ["Démarche administrative", "Paperwork"],
      tone: "grey",
    }),
    other: bi({ label: ["Autre", "Other"], tone: "grey" }),
  };

/**
 * The ways an application is sent: canonical slugs stored in data, rendered
 * in the interface (or report/AI) language by `channelLabel`.
 */
export const channels: readonly string[] = channelIds;

const channelPairs: Record<ChannelId, Bi> = {
  company_site: ["Site de l'entreprise", "Company website"],
  careers_portal: ["Portail carrières", "Careers portal"],
  linkedin: ["LinkedIn", "LinkedIn"],
  indeed: ["Indeed", "Indeed"],
  job_board: ["Site d'offres", "Job board"],
  employment_service: [
    "Service public de l'emploi",
    "Public employment service",
  ],
  email: ["E-mail", "E-mail"],
  temping_agency: ["Agence d'intérim", "Temping agency"],
  agency_site: ["Site de l'agence", "Agency website"],
  in_person: ["Sur place", "In person"],
  other: ["Autre", "Other"],
};

export function channelLabel(value: string, lang: UiLang = uiLang()): string {
  const pair = channelPairs[value as ChannelId];
  if (!pair) return value;
  return lang === "en" ? pair[1] : pair[0];
}
