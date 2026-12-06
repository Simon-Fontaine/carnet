/**
 * The demo: a fictional person's job search, to explore Carnet before
 * entering anything. Every name, organisation and address here is invented.
 * Dates are relative to today, so the demo always looks current. One click
 * ("Effacer la démo") removes it all.
 */
import { TEMPLATE } from "@carnet/core/cv";
import {
  PROFILE_FORMAT,
  PROFILE_VERSION,
  type Profile,
} from "@carnet/core/profile";
import { uiLang } from "~/i18n";
import { addDays, today } from "./dates";
import { idb } from "./db";
import { writePref } from "./prefs";
import { emptyStore, newId, now, replaceStore } from "./store";
import { stopSync } from "./sync";
import type {
  Activity,
  ActivityKind,
  AppEvent,
  Application,
  ApplicationKind,
  CvDoc,
  Lang,
  LetterDoc,
  Status,
  Store,
} from "./types";

const both = (fr: string, en: string) => ({ fr, en });
const namur = () => ({ city: "Namur", country: both("Belgique", "Belgium") });

/** Days since the Google Ads training, in the profile and the activities. */
const TRAINING = 15;

export function demoProfile(): Profile {
  // Periods follow the calendar: the current job always began three years ago.
  const year = Number(today().slice(0, 4));
  const ago = (years: number, month?: string) =>
    month ? `${year - years}-${month}` : String(year - years);
  return {
    format: PROFILE_FORMAT,
    version: PROFILE_VERSION,
    languages: ["fr", "en"],
    name: "John Doe",
    headline: both(
      "Chargé de communication et d'événements",
      "Communication and Events Officer",
    ),
    summary: both(
      "Plus de trois ans d'expérience en communication pour la culture et le secteur associatif : réseaux sociaux, relations presse et organisation d'événements, du budget au bilan.",
      "Over three years of communication work for culture and non-profits: social media, press relations and events, from budget to wrap-up.",
    ),
    contact: {
      email: "john.doe@example.com",
      location: namur(),
      website: "https://example.com/johndoe",
      links: [{ label: "LinkedIn", url: "https://example.com/in/johndoe" }],
    },
    sections: [
      {
        id: "experience",
        kind: "entries",
        title: both("Expérience professionnelle", "Work Experience"),
        entries: [
          {
            id: "corail",
            title: both("Chargé de communication", "Communication Officer"),
            subtitle: "Atelier Corail",
            period: { start: ago(3, "09"), end: "present" },
            location: namur(),
            summary: both(
              "Agence de communication pour des associations et des institutions culturelles.",
              "Communication agency for non-profits and cultural institutions.",
            ),
            tags: ["Canva", "InDesign", "Meta Business Suite", "Mailchimp"],
            highlights: [
              {
                id: "social",
                text: both(
                  "Gestion des réseaux sociaux de six clients : calendrier éditorial, visuels et rapports mensuels",
                  "Ran the social media of six clients: editorial calendar, visuals and monthly reports",
                ),
              },
              {
                id: "press",
                text: both(
                  "Rédaction de communiqués et suivi des relations presse pour trois lancements de saison",
                  "Wrote press releases and handled press relations for three season launches",
                ),
              },
              {
                id: "newsletter",
                text: both(
                  "Refonte de la newsletter d'un musée : modèle, segmentation et tests de lisibilité",
                  "Redesigned a museum's newsletter: template, segments and readability tests",
                ),
              },
            ],
          },
          {
            id: "festival",
            title: both("Assistant événementiel", "Events Assistant"),
            subtitle: both(
              "Festival Lumières d'Ardenne",
              "Lumières d'Ardenne Festival",
            ),
            period: { start: ago(4, "09"), end: ago(3, "08") },
            location: { city: "Dinant", country: both("Belgique", "Belgium") },
            highlights: [
              {
                id: "volunteers",
                text: both(
                  "Coordination de 80 bénévoles sur quatre jours de festival",
                  "Coordinated 80 volunteers over a four-day festival",
                ),
              },
              {
                id: "suppliers",
                text: both(
                  "Suivi des prestataires et du budget logistique",
                  "Followed up suppliers and the logistics budget",
                ),
              },
            ],
          },
          {
            id: "bookshop",
            title: both(
              "Vendeur (job étudiant)",
              "Sales Assistant (student job)",
            ),
            subtitle: both("Librairie Papyrus", "Papyrus Bookshop"),
            period: { start: ago(6, "07"), end: ago(4, "06") },
            location: namur(),
            summary: both(
              "Conseil, caisse et animation de rencontres avec des auteurs.",
              "Advice, till and author events.",
            ),
          },
        ],
      },
      {
        id: "education",
        kind: "entries",
        title: both("Formation", "Education"),
        entries: [
          {
            id: "bachelor",
            title: both(
              "Bachelier en communication",
              "Bachelor's degree in Communication",
            ),
            subtitle: both(
              "Haute École Ardenne-Condroz",
              "Ardenne-Condroz University College",
            ),
            period: { start: ago(7), end: ago(4) },
            location: namur(),
            summary: both(
              "Travail de fin d'études : la communication des petits festivals sur Instagram.",
              "Final thesis: how small festivals communicate on Instagram.",
            ),
          },
          {
            id: "ads",
            title: both("Formation Google Ads", "Google Ads Training"),
            subtitle: both(
              "Centre de compétences numériques",
              "Digital Skills Centre",
            ),
            period: { start: addDays(today(), -TRAINING).slice(0, 7) },
          },
        ],
      },
      {
        id: "skills",
        kind: "skills",
        title: both("Compétences et langues", "Skills and Languages"),
        groups: [
          {
            id: "communication",
            name: "Communication",
            items: [
              both("Rédaction web", "Web writing"),
              both("Réseaux sociaux", "Social media"),
              both("Relations presse", "Press relations"),
              both("Organisation d'événements", "Event planning"),
            ],
          },
          {
            id: "tools",
            name: both("Outils", "Tools"),
            items: ["Canva", "Adobe InDesign", "WordPress", "Mailchimp"],
          },
          {
            id: "languages",
            name: both("Langues", "Languages"),
            items: [
              both("Français – langue maternelle", "French – native"),
              both("Anglais – courant (C1)", "English – fluent (C1)"),
              both(
                "Néerlandais – intermédiaire (B1)",
                "Dutch – intermediate (B1)",
              ),
            ],
          },
        ],
      },
      {
        id: "interests",
        kind: "text",
        title: both("Centres d'intérêt", "Interests"),
        text: both(
          "Photographie argentique, randonnée, bénévolat dans un ciné-club.",
          "Film photography, hiking, volunteering at a film club.",
        ),
      },
    ],
  };
}

/** A text in both languages, or one that reads the same in both. */
type Said = string | [string, string];

interface Seed {
  company: string;
  position: [string, string];
  location: Said;
  kind: ApplicationKind;
  channel: string;
  /** Days ago it was sent; null while preparing. */
  sent: number | null;
  status: Status;
  contact?: string;
  description?: [string, string];
  /** `ago` below zero: still to come. */
  events?: {
    ago: number;
    kind: AppEvent["kind"];
    note: [string, string];
    time?: string;
    place?: string;
  }[];
  next?: { in: number; note: [string, string] };
  notes?: [string, string];
}

const seeds: Seed[] = [
  {
    company: "Agence Néolis",
    position: [
      "Chargé de communication digitale",
      "Digital Communication Officer",
    ],
    location: "Namur",
    kind: "offer",
    channel: "linkedin",
    sent: 18,
    status: "in_process",
    contact: "Claire Dubois (RH)",
    description: [
      "Agence de communication, 15 personnes. Réseaux sociaux et contenus pour des clients du secteur public.",
      "Communication agency, 15 people. Social media and content for public-sector clients.",
    ],
    events: [
      {
        ago: 17,
        kind: "acknowledged",
        note: ["Accusé de réception par e-mail", "Receipt confirmed by e-mail"],
      },
      {
        ago: 12,
        kind: "invitation",
        note: ["Invitation à un entretien RH", "Invited to an HR interview"],
      },
      {
        ago: 9,
        kind: "interview",
        note: ["Entretien RH en visio, 45 min", "HR video interview, 45 min"],
        time: "10:00",
      },
      {
        ago: -2,
        kind: "interview",
        note: [
          "Second entretien, avec la directrice",
          "Second interview, with the director",
        ],
        time: "14:00",
        place: "Namur",
      },
    ],
  },
  {
    company: "Collectif Ondes Courtes",
    position: [
      "Chargé de communication et partenariats",
      "Communication and Partnerships Officer",
    ],
    location: "Liège",
    kind: "offer",
    channel: "job_board",
    sent: 34,
    status: "offer",
    description: [
      "Radio associative et lieu culturel. Communication, partenaires et soirées.",
      "Community radio and cultural venue. Communication, partners and events.",
    ],
    events: [
      {
        ago: 27,
        kind: "invitation",
        note: ["Invitation à un entretien", "Invited to an interview"],
      },
      {
        ago: 23,
        kind: "interview",
        note: [
          "Entretien avec la coordinatrice",
          "Interview with the coordinator",
        ],
        time: "09:30",
      },
      {
        ago: 13,
        kind: "interview",
        note: [
          "Second entretien, avec le conseil d'administration",
          "Second interview, with the board",
        ],
        time: "16:00",
      },
      {
        ago: 2,
        kind: "offer",
        note: [
          "Proposition : CDD de 6 mois à temps plein",
          "Offer: six-month full-time contract",
        ],
      },
    ],
    next: { in: 3, note: ["Donner ma réponse", "Give my answer"] },
  },
  {
    company: "Fondation Terre Vive",
    position: ["Chargé de communication", "Communication Officer"],
    location: "Gembloux",
    kind: "offer",
    channel: "careers_portal",
    sent: 3,
    status: "sent",
    events: [
      {
        ago: 3,
        kind: "acknowledged",
        note: ["Accusé de réception automatique", "Automatic acknowledgement"],
      },
    ],
  },
  {
    company: "Studio Pastel",
    position: ["Chargé de projets événementiels", "Event Project Officer"],
    location: "Liège",
    kind: "offer",
    channel: "employment_service",
    // Quiet long enough for Today's "no news" reminder (staleDays), not
    // yet "no response" (noResponseDays).
    sent: 19,
    status: "sent",
  },
  {
    company: "Kiosque Média",
    position: ["Rédacteur web", "Web Writer"],
    location: "Namur",
    kind: "spontaneous",
    channel: "email",
    sent: 21,
    status: "sent",
    events: [
      {
        ago: 6,
        kind: "followup",
        note: ["Relance par e-mail", "Follow-up by e-mail"],
      },
    ],
  },
  {
    company: "Groupe Hélios",
    position: ["Assistant marketing", "Marketing Assistant"],
    location: ["Bruxelles", "Brussels"],
    kind: "offer",
    channel: "indeed",
    sent: 45,
    status: "sent",
  },
  {
    company: "Musée de la Pierre bleue",
    position: ["Chargé des publics", "Visitor Engagement Officer"],
    location: "Soignies",
    kind: "spontaneous",
    channel: "email",
    sent: 22,
    status: "on_hold",
    events: [
      {
        ago: 12,
        kind: "reply",
        note: [
          "Pas de poste pour l'instant, CV gardé pour la prochaine saison",
          "No opening for now, CV kept for next season",
        ],
      },
    ],
    next: {
      in: 60,
      note: [
        "Recontacter avant la prochaine saison",
        "Get back in touch before next season",
      ],
    },
  },
  {
    company: "Brasserie Vandermeer",
    position: ["Community manager", "Community Manager"],
    location: "Namur",
    kind: "offer",
    channel: "company_site",
    sent: 31,
    status: "rejected",
    events: [
      {
        ago: 18,
        kind: "rejection",
        note: [
          "Refus par e-mail, profil plus expérimenté retenu",
          "Rejected by e-mail, a more senior profile was chosen",
        ],
      },
    ],
  },
  {
    company: "Intérim Plus",
    position: [
      "Assistant administratif (intérim)",
      "Administrative Assistant (temp)",
    ],
    location: "Namur",
    kind: "agency",
    channel: "temping_agency",
    sent: 40,
    status: "withdrawn",
    events: [
      {
        ago: 38,
        kind: "interview",
        note: ["Entretien à l'agence", "Interview at the agency"],
        time: "14:30",
        place: "Namur",
      },
      {
        ago: 35,
        kind: "offer",
        note: ["Mission de 3 mois proposée", "Three-month assignment offered"],
      },
    ],
    notes: ["Refusée : horaires de nuit.", "Declined: night shifts."],
  },
  {
    company: "Éditions Brume",
    position: ["Assistant éditorial", "Editorial Assistant"],
    location: ["Bruxelles", "Brussels"],
    kind: "offer",
    channel: "linkedin",
    sent: 62,
    status: "rejected",
    events: [
      {
        ago: 52,
        kind: "test",
        note: ["Test de correction en ligne", "Online proofreading test"],
      },
      {
        ago: 41,
        kind: "rejection",
        note: ["Refus après le test", "Rejected after the test"],
      },
    ],
  },
  {
    company: "Coopérative Les Jardins de Hesbaye",
    position: [
      "Responsable communication (mi-temps)",
      "Communication Manager (part-time)",
    ],
    location: "Hannut",
    kind: "offer",
    channel: "",
    sent: null,
    status: "preparing",
    description: [
      "Coopérative maraîchère, 40 coopérateurs. Newsletter, site et marchés.",
      "Market-garden cooperative, 40 members. Newsletter, website and markets.",
    ],
    next: {
      in: 2,
      note: ["Envoyer avant la date limite", "Send before the deadline"],
    },
  },
  {
    company: "Théâtre du Moulin",
    position: ["Attaché de presse", "Press Officer"],
    location: "Mons",
    kind: "offer",
    channel: "",
    sent: null,
    status: "preparing",
  },
];

interface ActivitySeed {
  /** Below zero: still to come. */
  ago: number;
  kind: ActivityKind;
  organisation: Said;
  title: [string, string];
  detail?: [string, string];
  outcome?: [string, string];
  time?: string;
}

const service: Said = [
  "Service public de l'emploi",
  "Public Employment Service",
];

const activitySeeds: ActivitySeed[] = [
  {
    ago: 68,
    kind: "admin",
    organisation: service,
    title: [
      "Inscription comme demandeur d'emploi",
      "Registered as a jobseeker",
    ],
  },
  {
    ago: 40,
    kind: "appointment",
    organisation: service,
    title: [
      "Entretien de suivi avec ma conseillère",
      "Follow-up meeting with my adviser",
    ],
    outcome: ["Plan d'action mis à jour", "Action plan updated"],
    time: "09:30",
  },
  {
    ago: 29,
    kind: "session",
    organisation: service,
    title: [
      "Séance d'information : métiers de la communication",
      "Information session: communication jobs",
    ],
    outcome: ["Contacts de deux agences", "Contacts at two agencies"],
  },
  {
    ago: 20,
    kind: "test",
    organisation: ["Centre de langues", "Language centre"],
    title: ["Test de néerlandais", "Dutch test"],
    outcome: ["Niveau B1 confirmé", "B1 level confirmed"],
  },
  {
    ago: TRAINING,
    kind: "training",
    organisation: ["Centre de compétences numériques", "Digital Skills Centre"],
    title: ["Formation Google Ads (2 jours)", "Google Ads training (2 days)"],
    outcome: ["Attestation reçue", "Certificate received"],
  },
  {
    ago: 9,
    kind: "event",
    organisation: ["Salon de l'emploi de Namur", "Namur Job Fair"],
    title: ["Salon de l'emploi", "Job fair"],
    detail: ["CV remis à quatre entreprises", "Handed my CV to four companies"],
  },
  {
    // Yesterday, and no outcome yet: Today asks for one.
    ago: 1,
    kind: "contact",
    organisation: "Horizon RH",
    title: ["Appel d'une recruteuse", "Call from a recruiter"],
    detail: [
      "Un poste de chargé de communication, à confirmer",
      "A communication officer role, to be confirmed",
    ],
  },
  {
    ago: -6,
    kind: "appointment",
    organisation: service,
    title: ["Rendez-vous de suivi", "Follow-up appointment"],
    time: "11:00",
  },
];

/** The demo, in the interface language. */
export function demoStore(lang: Lang = uiLang()): Store {
  const pick = (said: Said) =>
    typeof said === "string" ? said : lang === "en" ? said[1] : said[0];
  const day = (ago: number) => addDays(today(), -ago);
  const stamp = now();
  const store = emptyStore(lang);
  store.profile = demoProfile();
  store.demo = true;
  store.startedAt = stamp;
  store.settings.defaultAccent = "#1f4e8c";
  store.settings.report = {
    organisation: pick(service),
    name: "",
    registration: "",
    since: day(70),
    subtitle: pick([
      "Bachelier en communication",
      "Bachelor's degree in Communication",
    ]),
  };

  store.applications = seeds.map(
    (seed): Application => ({
      id: newId(),
      company: seed.company,
      position: pick(seed.position),
      location: pick(seed.location),
      contact: seed.contact ?? "",
      kind: seed.kind,
      channel: seed.channel,
      lang,
      offerUrl: seed.kind === "offer" ? "https://example.com/offre" : "",
      reference: "",
      description: seed.description ? pick(seed.description) : "",
      offer: null,
      status: seed.status,
      appliedOn: seed.sent === null ? "" : day(seed.sent),
      next: seed.next
        ? { date: day(-seed.next.in), note: pick(seed.next.note) }
        : null,
      notes: seed.notes ? pick(seed.notes) : "",
      events: (seed.events ?? []).map((event) => ({
        id: newId(),
        date: day(event.ago),
        time: event.time ?? "",
        place: event.place ?? "",
        kind: event.kind,
        note: pick(event.note),
      })),
      createdAt: stamp,
      updatedAt: stamp,
    }),
  );

  store.activities = activitySeeds.map(
    (seed): Activity => ({
      id: newId(),
      date: day(seed.ago),
      time: seed.time ?? "",
      place: "",
      kind: seed.kind,
      organisation: pick(seed.organisation),
      title: pick(seed.title),
      detail: seed.detail ? pick(seed.detail) : "",
      outcome: seed.outcome ? pick(seed.outcome) : "",
      createdAt: stamp,
      updatedAt: stamp,
    }),
  );

  const application = (company: string) => {
    const found = store.applications.find((a) => a.company === company);
    if (!found) throw new Error(`The demo has no ${company}.`);
    return found;
  };
  const neolis = application("Agence Néolis");
  const radio = application("Collectif Ondes Courtes");
  const museum = application("Musée de la Pierre bleue");
  const jardins = application("Coopérative Les Jardins de Hesbaye");

  const frozen = {
    profile: structuredClone(store.profile),
    template: { ...TEMPLATE },
  };
  const base = {
    showPhone: true,
    showPhoto: false,
    accent: store.settings.defaultAccent,
    createdAt: stamp,
    updatedAt: stamp,
  };
  const sections = [
    { id: "summary", on: true },
    { id: "experience", on: true },
    { id: "education", on: true },
    { id: "skills", on: true },
    { id: "interests", on: false },
  ];
  const cv = (
    of: Application | null,
    sent: boolean,
    text: CvDoc["text"] = {},
  ): CvDoc => ({
    ...base,
    id: newId(),
    kind: "cv",
    title: of ? `CV – ${of.company}` : pick(["CV général", "General CV"]),
    lang,
    applicationId: of?.id ?? null,
    sentAt: sent && of ? `${of.appliedOn}T09:00:00.000Z` : "",
    frozen: sent ? frozen : null,
    sections,
    text,
  });
  const cvs: CvDoc[] = [
    cv(neolis, true, {
      "experience:corail:b:social": {
        [lang]: pick([
          "Gestion des réseaux sociaux de six clients publics et associatifs : calendrier éditorial, visuels et rapports mensuels",
          "Ran the social media of six public and non-profit clients: editorial calendar, visuals and monthly reports",
        ]),
      },
    }),
    cv(radio, true),
    cv(jardins, false),
    {
      ...cv(null, false),
      sections: sections.map((s) =>
        s.id === "interests" ? { ...s, on: true } : s,
      ),
    },
    {
      ...cv(null, false),
      title: lang === "en" ? "CV (French)" : "CV (anglais)",
      lang: lang === "en" ? "fr" : "en",
    },
  ];

  // "au poste de chargé de…": a job title is lower case inside a French sentence.
  const lower = (title: string) =>
    title.charAt(0).toLowerCase() + title.slice(1);
  const letter = (
    of: Application,
    paragraphs: [string, string][],
    sent: boolean,
  ): LetterDoc => ({
    ...base,
    id: newId(),
    kind: "letter",
    title: `${pick(["Lettre", "Letter"])} – ${of.company}`,
    lang,
    applicationId: of.id,
    sentAt: sent ? `${of.appliedOn}T09:00:00.000Z` : "",
    frozen: sent ? frozen : null,
    headline: {},
    recipient: `${of.company}\n${pick(["Service des ressources humaines", "Human Resources"])}\n${of.location}`,
    place: "Namur",
    date: of.appliedOn || today(),
    subject:
      of.kind === "spontaneous"
        ? pick([
            `Candidature spontanée : ${lower(of.position)}`,
            `Unsolicited application: ${of.position}`,
          ])
        : pick([
            `Candidature au poste de ${lower(of.position)}`,
            `Application for the ${of.position} position`,
          ]),
    greeting: pick(["Madame, Monsieur,", "Dear Sir or Madam,"]),
    paragraphs: paragraphs.map((p) => ({ id: newId(), text: pick(p) })),
    closing: pick([
      "Je vous prie d'agréer, Madame, Monsieur, l'expression de mes salutations distinguées.",
      "Yours faithfully,",
    ]),
    signature: "",
  });

  const letters: LetterDoc[] = [
    letter(
      neolis,
      [
        [
          "Votre offre de chargé de communication digitale a retenu toute mon attention : travailler pour des clients publics, du calendrier éditorial au rapport mensuel, c'est ce que je fais chaque jour chez Atelier Corail.",
          "Your offer for a Digital Communication Officer caught my attention: working for public clients, from the editorial calendar to the monthly report, is what I do every day at Atelier Corail.",
        ],
        [
          "J'y gère les réseaux sociaux de six clients et j'ai repensé la newsletter d'un musée, de son modèle à sa segmentation. Auparavant, au Festival Lumières d'Ardenne, j'ai appris à tenir un planning serré avec de nombreux intervenants.",
          "There I run the social media of six clients and I redesigned a museum's newsletter, from its template to its segments. Before that, at the Lumières d'Ardenne Festival, I learnt to keep a tight schedule with many people involved.",
        ],
        [
          "Je serais heureux de vous expliquer de vive voix ce que je pourrais apporter à votre équipe.",
          "I would be glad to tell you in person what I could bring to your team.",
        ],
      ],
      true,
    ),
    letter(
      museum,
      [
        [
          "Votre musée fait découvrir la pierre bleue à des publics toujours plus variés, et j'aimerais y contribuer. Je vous propose mes services pour l'accueil des publics ou la communication.",
          "Your museum brings blue stone to an ever wider audience, and I would like to help. I am offering my services in visitor engagement or communication.",
        ],
        [
          "Chez Atelier Corail, j'ai repensé la newsletter d'un musée et j'anime les réseaux sociaux d'institutions culturelles. Au Festival Lumières d'Ardenne, j'ai accueilli le public et coordonné 80 bénévoles.",
          "At Atelier Corail, I redesigned a museum's newsletter and I run the social media of cultural institutions. At the Lumières d'Ardenne Festival, I welcomed visitors and coordinated 80 volunteers.",
        ],
        [
          "Je serais heureux de vous rencontrer pour en parler.",
          "I would be glad to meet you and talk about it.",
        ],
      ],
      true,
    ),
    letter(
      jardins,
      [
        [
          "Maraîchage, circuits courts et vie coopérative : votre projet me parle, et votre offre de responsable communication à mi-temps correspond à ce que je cherche.",
          "Market gardening, short supply chains and cooperative life: your project speaks to me, and your part-time communication manager offer is what I am looking for.",
        ],
      ],
      false,
    ),
  ];

  store.documents = [...cvs, ...letters];
  return store;
}

/** Start the demo (only offered while nothing has been entered). */
export async function startDemo(lang: Lang = uiLang()) {
  await replaceStore(demoStore(lang));
}

/** Remove the demo and everything done with it; back to the welcome page. */
export async function clearDemo() {
  await stopSync();
  await replaceStore(
    { ...emptyStore(uiLang()), startedAt: "" },
    { sync: false },
  );
  await idb.clear("chats");
  await idb.clear("files");
  for (const key of [
    "carnet-tour",
    "carnet-profile-writing",
    "carnet-assistant",
    "carnet-editor-left",
    "carnet-editor-assistant",
  ])
    writePref(key, null);
  window.dispatchEvent(new CustomEvent("carnet:reset-tour"));
}
