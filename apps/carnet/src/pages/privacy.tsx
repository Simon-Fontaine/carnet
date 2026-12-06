/** /privacy — what stays on the device, and the few things that leave it. */
import { type ReactNode, useEffect } from "react";
import { ConsentLink } from "~/components/consent";
import { PublicFrame } from "~/components/public-frame";
import { ButtonLink } from "~/components/ui";
import { t, useUiLang } from "~/i18n";
import { useStore } from "~/lib/store";
import { useHash } from "~/router";

const UPDATED = { fr: "6 décembre 2026", en: "6 December 2026" };
const SOURCE = "https://github.com/Simon-Fontaine/carnet";
const link = "font-medium text-accent underline-offset-2 hover:underline";

function H2({ id, children }: { id?: string; children: ReactNode }) {
  return (
    <h2
      id={id}
      className="mt-10 scroll-mt-6 font-display text-xl font-semibold tracking-tight text-ink"
    >
      {children}
    </h2>
  );
}

function H3({ id, children }: { id?: string; children: ReactNode }) {
  return (
    <h3 id={id} className="mt-6 scroll-mt-6 font-semibold text-ink">
      {children}
    </h3>
  );
}

const Code = ({ children }: { children: ReactNode }) => (
  <code className="rounded-xs bg-sunken px-1 py-0.5 font-mono text-[0.9em]">
    {children}
  </code>
);

function French() {
  return (
    <>
      <h1 className="font-display text-3xl font-semibold tracking-tight text-ink">
        Confidentialité
      </h1>
      <p className="mt-1 text-sm text-ink-3">
        Dernière mise à jour : {UPDATED.fr}
      </p>
      <p className="mt-6 text-md">
        <strong>En bref : vos données restent sur votre appareil.</strong>{" "}
        Carnet n'a ni compte, ni serveur, ni base de données. Ce que vous
        saisissez est enregistré dans votre navigateur et n'en sort que si vous
        le décidez.
      </p>

      <H2>Sur votre appareil</H2>
      <ul>
        <li>
          Candidatures, démarches, documents, fichiers et conversations avec
          l'assistant sont dans le stockage de ce navigateur (IndexedDB), vos
          préférences dans localStorage.
        </li>
        <li>
          <strong>
            Effacer les données de navigation de ce site efface tout ce qui n'a
            pas été sauvegardé.
          </strong>
        </li>
        <li>
          Une sauvegarde est un fichier .zip que vous téléchargez. Avec Chrome
          ou Edge, la sauvegarde automatique écrit dans un dossier de votre
          choix : s'il est synchronisé (OneDrive, Dropbox…), ce service reçoit
          vos données selon ses conditions.
        </li>
        <li>
          Les clés d'IA et les conversations ne vont jamais dans une sauvegarde.
        </li>
      </ul>

      <H2>Ce qui en sort</H2>
      <H3>L'hébergement</H3>
      <p>
        Vercel héberge le site et reçoit, comme tout hébergeur, ce qu'il faut
        pour servir les pages : adresse IP, navigateur, page demandée. Jamais
        vos données.
      </p>
      <H3 id="analytics">La mesure d'audience</H3>
      <p>
        Seulement si vous l'acceptez. Vercel Web Analytics, sans cookie, reçoit
        alors le type de page vue (par exemple <Code>/applications/[id]</Code>,
        jamais un identifiant ni ce que vous écrivez), la page d'origine, le
        pays, l'appareil et le navigateur. Le signal Global Privacy Control vaut
        refus. <ConsentLink className={link} />
      </p>
      <H3>L'assistant IA, si vous en connectez un</H3>
      <p>
        Vos demandes partent directement de votre navigateur vers le service
        choisi, sans passer par Carnet : OpenRouter (<Code>openrouter.ai</Code>
        ), qui les transmet au fournisseur du modèle, ou, avec votre propre clé,
        Anthropic (<Code>api.anthropic.com</Code>), OpenAI (
        <Code>api.openai.com</Code>) ou Google (
        <Code>generativelanguage.googleapis.com</Code>). Ces services les
        traitent selon leurs propres conditions.
      </p>
      <ul>
        <li>
          Dans l'éditeur, l'assistant reçoit votre message, le document ouvert,
          votre profil et la candidature liée. Pour lire une offre, le service
          ouvre lui-même son adresse.
        </li>
        <li>
          Sur les autres pages, il reçoit votre message et l'état de votre
          recherche : candidatures, démarches, liste des documents et profil.
        </li>
        <li>
          Jamais envoyés : votre nom, vos coordonnées, votre photo, la personne
          de contact et les notes privées d'une candidature, vos fichiers.
        </li>
        <li>En copier-coller, c'est vous qui transmettez la demande.</li>
      </ul>
      <p>
        Une clé ne part que vers son fournisseur, et la politique de sécurité du
        contenu (CSP) empêche la page de contacter toute autre adresse.
      </p>

      <H2>Vos droits</H2>
      <p>
        Carnet ne détient rien sur vous : rien à consulter, corriger ou
        supprimer de son côté. Réglages › « Tout effacer » vide ce navigateur.
        Pour l'assistant, adressez-vous au service connecté.
      </p>

      <H2>Code source</H2>
      <p>
        Carnet est un logiciel libre, sous licence AGPL-3.0 : chacun peut lire
        son{" "}
        <a href={SOURCE} target="_blank" rel="noreferrer" className={link}>
          code source
        </a>{" "}
        et vérifier ce qu'il fait. Une question ? Écrivez à l'auteur depuis son
        site (« Créé par », en bas de page).
      </p>
    </>
  );
}

function English() {
  return (
    <>
      <h1 className="font-display text-3xl font-semibold tracking-tight text-ink">
        Privacy
      </h1>
      <p className="mt-1 text-sm text-ink-3">Last updated: {UPDATED.en}</p>
      <p className="mt-6 text-md">
        <strong>In short: your data stays on your device.</strong> Carnet has no
        accounts, no server and no database. What you enter is stored in your
        browser and only leaves it if you decide so.
      </p>

      <H2>On your device</H2>
      <ul>
        <li>
          Applications, activities, documents, files and conversations with the
          assistant are in this browser's storage (IndexedDB), your preferences
          in localStorage.
        </li>
        <li>
          <strong>
            Clearing this site's browsing data deletes everything that wasn't
            backed up.
          </strong>
        </li>
        <li>
          A backup is a .zip file you download. With Chrome or Edge, the
          automatic backup writes to a folder you choose: if it is synced
          (OneDrive, Dropbox…), that service receives your data under its own
          terms.
        </li>
        <li>AI keys and conversations never go into a backup.</li>
      </ul>

      <H2>What leaves it</H2>
      <H3>Hosting</H3>
      <p>
        Vercel hosts the site and, like any host, receives what it takes to
        serve the pages: IP address, browser, page requested. Never your data.
      </p>
      <H3 id="analytics">Audience measurement</H3>
      <p>
        Only if you accept it. Vercel Web Analytics, without cookies, then
        receives the kind of page viewed (for example{" "}
        <Code>/applications/[id]</Code>, never an identifier or what you write),
        the page you came from, the country, the device and the browser. The
        Global Privacy Control signal counts as a refusal.{" "}
        <ConsentLink className={link} />
      </p>
      <H3>The AI assistant, if you connect one</H3>
      <p>
        Your requests go straight from your browser to the service you chose,
        never through Carnet: OpenRouter (<Code>openrouter.ai</Code>), which
        passes them on to the model's provider, or, with your own key, Anthropic
        (<Code>api.anthropic.com</Code>), OpenAI (<Code>api.openai.com</Code>)
        or Google (<Code>generativelanguage.googleapis.com</Code>). These
        services handle them under their own terms.
      </p>
      <ul>
        <li>
          In the editor, the assistant receives your message, the open document,
          your profile and the linked application. To read an offer, the service
          opens its address itself.
        </li>
        <li>
          On other pages, it receives your message and where your search stands:
          applications, activities, the list of documents and your profile.
        </li>
        <li>
          Never sent: your name, contact details and photo, an application's
          contact person and private notes, your files.
        </li>
        <li>In copy and paste mode, you pass the request on yourself.</li>
      </ul>
      <p>
        A key only goes to its provider, and a content security policy (CSP)
        stops the page from contacting any other address.
      </p>

      <H2>Your rights</H2>
      <p>
        Carnet holds nothing about you: nothing to access, correct or delete on
        its side. Settings › "Erase everything" empties this browser. For the
        assistant, contact the service you connected.
      </p>

      <H2>Source code</H2>
      <p>
        Carnet is free software, under the AGPL-3.0 licence: anyone can read its{" "}
        <a href={SOURCE} target="_blank" rel="noreferrer" className={link}>
          source code
        </a>{" "}
        and check what it does. A question? Write to the author through their
        website ("Made by", at the bottom of the page).
      </p>
    </>
  );
}

export default function Privacy() {
  const lang = useUiLang();
  const store = useStore();
  const started = Boolean(store.startedAt);
  const hash = useHash();
  // /privacy#analytics: this page loads after the app, so it scrolls itself.
  useEffect(() => {
    if (hash) document.getElementById(hash)?.scrollIntoView({ block: "start" });
  }, [hash]);
  return (
    <PublicFrame
      action={
        <ButtonLink href={started ? "/" : "/welcome"} variant="primary">
          {started
            ? t("Ouvrir Carnet", "Open Carnet")
            : t("Commencer", "Get started")}
        </ButtonLink>
      }
    >
      <article className="mx-auto max-w-2xl px-4 pt-6 pb-16 text-ink-2 sm:px-6 md:pt-12 [&_li]:mt-1.5 [&_p]:mt-3 [&_strong]:text-ink [&_ul]:mt-3 [&_ul]:list-disc [&_ul]:pl-5">
        {lang === "fr" ? <French /> : <English />}
      </article>
    </PublicFrame>
  );
}
