/**
 * Interface text for the website (labels, headings, legal pages).
 * Career content lives in `profile.json`.
 *
 * Every text is `{ fr: "…", en: "…" }`. Values can be functions when they
 * need variables (e.g. a year or a project name).
 */
import { typeset } from "@carnet/core/text";
import type { Locale } from "@/i18n/config";

type Localized<T> = Record<Locale, T>;
type Leaf = Localized<string> | Localized<(...args: never[]) => string>;
type UiTree = { [key: string]: Leaf | UiTree };
/** The tree with each text in one language. */
type InLocale<T> =
  T extends Localized<infer V> ? V : { [K in keyof T]: InLocale<T[K]> };

export const ui = {
  meta: {
    siteName: { fr: "Portfolio", en: "Portfolio" },
  },
  nav: {
    label: { fr: "Navigation principale", en: "Main navigation" },
    skip: { fr: "Aller au contenu principal", en: "Skip to main content" },
    home: { fr: "Accueil", en: "Home" },
    open: { fr: "Ouvrir le menu", en: "Open menu" },
    close: { fr: "Fermer le menu", en: "Close menu" },
    menu: { fr: "Menu", en: "Menu" },
    language: {
      fr: "Read this site in English",
      en: "Lire ce site en français",
    },
  },
  // Section titles of the website.
  sections: {
    experience: { fr: "Expérience professionnelle", en: "Work Experience" },
    projects: { fr: "Projets", en: "Projects" },
    skills: { fr: "Compétences et langues", en: "Skills and Languages" },
    education: { fr: "Formation", en: "Education" },
    languages: { fr: "Langues", en: "Languages" },
    contact: { fr: "Contact", en: "Contact" },
  },
  // Short navigation labels (website header).
  navItems: {
    top: { fr: "Présentation", en: "Introduction" },
    experience: { fr: "Expérience", en: "Experience" },
    projects: { fr: "Projets", en: "Projects" },
    skills: { fr: "Compétences", en: "Skills" },
    education: { fr: "Formation", en: "Education" },
    contact: { fr: "Contact", en: "Contact" },
  },
  intros: {
    skills: {
      fr: "Les technologies que j'ai utilisées en stage, en cours ou dans mes projets.",
      en: "The technologies I have used during my internship, in class or in my own projects.",
    },
  },
  // Read by screen readers next to the icons under the introduction.
  hero: {
    basedIn: { fr: "Lieu", en: "Location" },
    languages: { fr: "Langues", en: "Languages" },
    graduated: { fr: "Diplôme", en: "Degree" },
  },
  actions: {
    viewCv: { fr: "Voir mon CV", en: "View my CV" },
    downloadCv: { fr: "Télécharger mon CV", en: "Download my CV" },
    contact: { fr: "M'écrire", en: "Email me" },
    copyEmail: { fr: "Copier l'adresse", en: "Copy address" },
    copied: { fr: "Copié", en: "Copied" },
    sourceCode: { fr: "Code source", en: "Source code" },
    demo: { fr: "Voir le projet", en: "View project" },
    backToTop: { fr: "Retour en haut", en: "Back to top" },
  },
  labels: {
    present: { fr: "Aujourd'hui", en: "Present" },
    newTab: { fr: "(nouvel onglet)", en: "(opens in a new tab)" },
    technologies: { fr: "Technologies", en: "Technologies" },
    context: { fr: "Cadre", en: "Context" },
    date: { fr: "Date", en: "Date" },
    contribution: { fr: "Ma contribution", en: "My contribution" },
    moreProjects: { fr: "Autres projets", en: "More projects" },
    onGithub: {
      fr: (project: string) => `Code source de ${project} sur GitHub`,
      en: (project: string) => `${project} source code on GitHub`,
    },
  },
  contact: {
    text: {
      fr: "Je suis disponible immédiatement pour un premier poste en développement logiciel ou en informatique. Le plus simple est de m'écrire par e-mail.",
      en: "I'm available immediately for a first role in software development or IT. The easiest way to reach me is by email.",
    },
    linkedin: { fr: "Je suis aussi sur", en: "I'm also on" },
  },
  theme: {
    toggle: { fr: "Changer de thème", en: "Toggle theme" },
  },
  // The analytics card (consent.tsx) and its footer link.
  consent: {
    title: { fr: "Mesure d'audience", en: "Analytics" },
    text: {
      fr: "J'utilise une mesure d'audience anonyme, sans cookies, pour savoir comment mon portfolio est consulté.",
      en: "I use anonymous, cookie-free analytics to learn how my portfolio is viewed.",
    },
    more: { fr: "En savoir plus", en: "Learn more" },
    accept: { fr: "Accepter", en: "Accept" },
    decline: { fr: "Refuser", en: "Decline" },
    accepted: { fr: "Vous l'avez acceptée.", en: "You accepted it." },
    declined: { fr: "Vous l'avez refusée.", en: "You declined it." },
    gpc: {
      fr: "Elle est refusée, car votre navigateur envoie le signal Global Privacy Control.",
      en: "It is off because your browser sends the Global Privacy Control signal.",
    },
  },
  footer: {
    copyright: {
      fr: (year: number, name: string) => `© ${year} ${name}`,
      en: (year: number, name: string) => `© ${year} ${name}`,
    },
    privacy: { fr: "Confidentialité", en: "Privacy" },
    links: { fr: "Liens du pied de page", en: "Footer links" },
  },
  errors: {
    notFoundTitle: { fr: "Page introuvable", en: "Page not found" },
    notFoundText: {
      fr: "Cette page n'existe pas, ou elle n'existe plus.",
      en: "This page doesn't exist, or no longer does.",
    },
    errorTitle: {
      fr: "Impossible d'afficher cette page",
      en: "Unable to display this page",
    },
    errorText: {
      fr: "Quelque chose s'est mal passé. Vous pouvez réessayer ou revenir à l'accueil.",
      en: "Something went wrong. You can try again or go back to the home page.",
    },
    retry: { fr: "Réessayer", en: "Try again" },
    home: { fr: "Retour à l'accueil", en: "Back to the home page" },
  },
  // The public CV page (/fr/cv, /en/cv), the source of the two PDFs.
  cv: {
    title: { fr: "CV", en: "CV" },
    description: {
      fr: "Mon CV, tel qu'il est imprimé.",
      en: "My CV, exactly as it prints.",
    },
    download: { fr: "Télécharger le PDF", en: "Download the PDF" },
    print: { fr: "Imprimer", en: "Print" },
    back: { fr: "Retour au portfolio", en: "Back to portfolio" },
  },
  privacy: {
    title: { fr: "Confidentialité", en: "Privacy" },
    description: {
      fr: "Ce que ce site enregistre, et surtout ce qu'il n'enregistre pas.",
      en: "What this site stores, and above all what it doesn't.",
    },
    intro: {
      fr: "Ce site présente mon parcours et mes projets. Ni compte, ni formulaire, ni publicité, ni cookie, et une mesure d'audience anonyme seulement si vous l'acceptez.",
      en: "This site presents my background and my projects. No accounts, no forms, no ads, no cookies, and anonymous analytics only if you accept them.",
    },
    sections: {
      owner: {
        title: { fr: "Responsable et contact", en: "Owner and contact" },
        text: {
          fr: (email: string) =>
            `Simon Fontaine, à Bruxelles (Belgique). Pour toute question ou pour exercer vos droits : ${email}.`,
          en: (email: string) =>
            `Simon Fontaine, in Brussels, Belgium. For any question, or to exercise your rights: ${email}.`,
        },
      },
      preferences: {
        title: { fr: "Vos préférences", en: "Your preferences" },
        text: {
          fr: "Le thème choisi est gardé dans votre navigateur (stockage local, clé « theme »), sans aucun identifiant ; sans choix, le site suit votre système. La langue proposée suit celle de votre navigateur.",
          en: "The theme you choose is kept in your browser (local storage, key “theme”), with no identifier; otherwise the site follows your system. The language offered follows your browser's.",
        },
      },
      hosting: {
        title: { fr: "Hébergement", en: "Hosting" },
        text: {
          fr: "Vercel héberge le site et reçoit, à chaque visite, ce qu'il faut pour afficher la page : votre adresse IP, la page demandée, votre navigateur. Il peut en garder des journaux techniques pour faire fonctionner et sécuriser le service.",
          en: "Vercel hosts the site and receives, on each visit, what it takes to show the page: your IP address, the page requested, your browser. It may keep technical logs to run and secure the service.",
        },
      },
      analytics: {
        title: { fr: "Mesure d'audience", en: "Analytics" },
        text: {
          fr: "Seulement si vous l'acceptez : Vercel Web Analytics et Speed Insights mesurent les pages lues et leur vitesse (adresse de la page sans ce qui suit « ? » ou « # », site d'origine, pays, appareil, navigateur, système, temps de chargement). Sans cookie et sans lien avec vous ni avec votre adresse IP : une visite est reconnue par un code effacé après 24 heures, et je n'en vois que des totaux. Le signal Global Privacy Control vaut refus. Votre choix est gardé dans votre navigateur (clé « analytics-consent ») et se change avec le lien « Mesure d'audience » en bas de page.",
          en: "Only if you accept: Vercel Web Analytics and Speed Insights measure which pages are read and how fast they load (the page address without anything after “?” or “#”, the site you came from, country, device, browser, system, loading times). No cookies, and nothing tied to you or your IP address: a visit is recognised by a code deleted after 24 hours, and I only see totals. The Global Privacy Control signal counts as a refusal. Your choice is kept in your browser (key “analytics-consent”) and changes with the “Analytics” link at the bottom of the page.",
        },
      },
      carnet: {
        title: { fr: "Carnet", en: "Carnet" },
        text: {
          fr: "Carnet, mon application de recherche d'emploi, n'a ni compte ni serveur : vos données restent dans votre navigateur. Son assistant IA est facultatif, et vos demandes partent alors directement vers le service que vous choisissez. Le détail est sur sa propre page de confidentialité.",
          en: "Carnet, my job search app, has no accounts and no server: your data stays in your browser. Its AI assistant is optional, and your requests then go straight to the service you choose. The details are on its own privacy page.",
        },
      },
      contact: {
        title: { fr: "E-mail et liens", en: "Email and links" },
        text: {
          fr: "Le lien e-mail ouvre votre messagerie : le site n'envoie rien lui-même, et je n'utilise vos e-mails que pour vous répondre. Les sites liés (GitHub, LinkedIn…) ne reçoivent rien avant que vous ouvriez leurs liens.",
          en: "The email link opens your own email app: the site sends nothing itself, and I only use your emails to reply. Linked sites (GitHub, LinkedIn…) receive nothing until you open their links.",
        },
      },
      rights: {
        title: { fr: "Vos droits", en: "Your rights" },
        text: {
          fr: "Vous pouvez me demander l'accès à vos données, leur correction ou leur effacement, vous opposer à leur usage, et vous plaindre auprès de l'Autorité de protection des données. Ni profilage, ni décision automatisée.",
          en: "You can ask me for access to your data, for its correction or deletion, object to its use, and complain to the Belgian Data Protection Authority. No profiling, no automated decisions.",
        },
      },
      source: {
        title: { fr: "Code source", en: "Source code" },
        text: {
          fr: "Le code de ce site et de Carnet est public, sous licence AGPL-3.0 : chacun peut vérifier ce qu'ils font.",
          en: "The code of this site and of Carnet is public, under the AGPL-3.0 licence: anyone can check what they do.",
        },
      },
    },
    resourcesTitle: { fr: "Pour en savoir plus", en: "Further information" },
    authority: {
      fr: "Autorité de protection des données",
      en: "Belgian Data Protection Authority",
    },
    authorityUrl: {
      fr: "https://www.autoriteprotectiondonnees.be/citoyen",
      en: "https://www.dataprotectionauthority.be/citizen",
    },
    host: {
      fr: "Politique de confidentialité de Vercel",
      en: "Vercel privacy notice",
    },
    carnetPrivacy: {
      fr: "Confidentialité de Carnet",
      en: "Carnet's privacy page",
    },
    code: { fr: "Code source sur GitHub", en: "Source code on GitHub" },
  },
} satisfies UiTree;

function inLocale(tree: Leaf | UiTree, locale: Locale): unknown {
  if (locale in tree) {
    const own = (tree as Leaf)[locale];
    return typeof own === "string" ? typeset(own, locale) : own;
  }
  return Object.fromEntries(
    Object.entries(tree).map(([key, value]) => [key, inLocale(value, locale)]),
  );
}

/** The interface text in one language, French text with French spacing. */
export const uiText = (locale: Locale) =>
  inLocale(ui, locale) as InLocale<typeof ui>;
