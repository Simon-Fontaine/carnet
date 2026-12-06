/**
 * /welcome — the first start: the interface's language, then a profile
 * (written in a few fields, or imported from an existing CV), a backup to
 * restore, or the demo.
 */
import { emptyProfile, type Profile } from "@carnet/core/profile";
import {
  type FormEvent,
  lazy,
  type ReactNode,
  Suspense,
  useState,
} from "react";
import { Icon, type IconName } from "~/components/icons";
import { toast, toastError } from "~/components/overlays";
import { PublicFrame } from "~/components/public-frame";
import { RestoreButton } from "~/components/restore";
import { Button, Field, Input, Spinner } from "~/components/ui";
import { type Lang, t, uiLang, useUiLang } from "~/i18n";
import { startWith } from "~/lib/actions";
import { startDemo } from "~/lib/demo";
import { navigate, useSearchParams } from "~/router";

const ImportCv = lazy(() =>
  import("~/ai/import-cv").then((m) => ({ default: m.ImportCv })),
);

function Choice({
  icon,
  title,
  children,
  onClick,
  open,
  busy,
}: {
  icon: IconName;
  title: string;
  children: ReactNode;
  onClick: () => void;
  open?: boolean;
  busy?: boolean;
}) {
  return (
    <button
      type="button"
      disabled={busy}
      onClick={onClick}
      aria-expanded={open}
      className="flex w-full items-start gap-4 rounded-lg border border-line bg-surface p-4 text-left shadow-sm transition-colors hover:border-line-strong hover:bg-hover disabled:opacity-60 aria-expanded:border-accent aria-expanded:bg-surface"
    >
      <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-accent-soft text-accent">
        {busy ? <Spinner /> : <Icon name={icon} />}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block font-semibold">{title}</span>
        <span className="mt-0.5 block text-ink-2">{children}</span>
      </span>
      <Icon
        name={open ? "chevronDown" : "chevronRight"}
        className="mt-2.5 shrink-0 text-ink-3"
      />
    </button>
  );
}

/** The few fields that start a profile; the rest is written in Profil. */
function ProfileForm({ lang }: { lang: Lang }) {
  const [name, setName] = useState("");
  const [headline, setHeadline] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [city, setCity] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    const profile: Profile = emptyProfile(lang);
    profile.name = name.trim();
    const title = headline.trim();
    profile.headline = !title
      ? ""
      : lang === "fr"
        ? { fr: title }
        : { en: title };
    profile.contact = {
      links: [],
      ...(email.trim() && { email: email.trim() }),
      ...(phone.trim() && { phone: phone.trim() }),
      ...(city.trim() && { location: { city: city.trim() } }),
    };
    setBusy(true);
    startWith(profile, lang)
      .then(() => {
        navigate("/profile");
        toast(
          t(
            "Votre carnet est prêt. Ajoutez maintenant vos expériences, votre formation et vos compétences.",
            "Your notebook is ready. Now add your experience, education and skills.",
          ),
          { duration: 8000 },
        );
      })
      .catch((error) => {
        setBusy(false);
        toastError(error);
      });
  };

  return (
    <form
      onSubmit={submit}
      className="mt-3 grid gap-4 rounded-lg border border-line bg-surface p-5 sm:grid-cols-2"
    >
      <Field label={t("Prénom et nom", "Full name")}>
        <Input
          value={name}
          onChange={(e) => setName(e.target.value)}
          required
          maxLength={100}
          autoComplete="name"
        />
      </Field>
      <Field
        label={t("Titre", "Headline")}
        optional
        hint={t("Le métier que vous cherchez", "The job you're looking for")}
      >
        <Input
          value={headline}
          onChange={(e) => setHeadline(e.target.value)}
          maxLength={120}
          placeholder={t(
            "ex. Comptable, Développeuse web…",
            "e.g. Accountant, Web developer…",
          )}
        />
      </Field>
      <Field label={t("E-mail", "Email")} optional>
        <Input
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          maxLength={200}
          autoComplete="email"
        />
      </Field>
      <Field label={t("Téléphone", "Phone")} optional>
        <Input
          type="tel"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          maxLength={40}
          autoComplete="tel"
        />
      </Field>
      <Field label={t("Ville", "City")} optional>
        <Input
          value={city}
          onChange={(e) => setCity(e.target.value)}
          maxLength={80}
          autoComplete="address-level2"
        />
      </Field>
      <div className="flex items-end justify-end">
        <Button
          type="submit"
          variant="primary"
          busy={busy}
          disabled={!name.trim()}
        >
          {t("Créer mon carnet", "Create my notebook")}
        </Button>
      </div>
    </form>
  );
}

export default function Welcome() {
  const lang = useUiLang();
  const params = useSearchParams();
  // Back from OpenRouter's sign-in during an import: the dialog opens again.
  const [importing, setImporting] = useState(params.get("import") === "1");
  const [writing, setWriting] = useState(false);
  const [demoBusy, setDemoBusy] = useState(false);

  const imported = (profile: Profile) =>
    startWith(profile, uiLang())
      .then(() => {
        setImporting(false);
        navigate("/profile");
        toast(
          t(
            "Profil créé d'après votre CV : relisez-le.",
            "Profile created from your CV: read it through.",
          ),
          { duration: 8000 },
        );
      })
      .catch(toastError);

  return (
    <PublicFrame>
      <div className="mx-auto max-w-2xl px-4 pt-6 pb-16 sm:px-6 md:pt-12">
        <h1 className="font-display text-3xl font-semibold tracking-tight">
          {t("Bienvenue dans Carnet", "Welcome to Carnet")}
        </h1>
        <p className="mt-3 flex items-start gap-2 text-md text-ink-2">
          <Icon name="lock" className="mt-0.5 shrink-0 text-green" />
          <span>
            <strong className="text-ink">
              {t(
                "Vos données restent sur votre appareil.",
                "Your data stays on your device.",
              )}
            </strong>{" "}
            {t(
              "Carnet les enregistre dans ce navigateur. Effacer ses données de navigation les supprimerait : Carnet vous rappellera de faire des sauvegardes.",
              "Carnet stores it in this browser. Clearing its browsing data would delete it: Carnet will remind you to make backups.",
            )}
          </span>
        </p>

        <h2 className="mt-10 font-semibold">
          {t("Comment voulez-vous commencer ?", "How would you like to start?")}
        </h2>
        <div className="mt-3 flex flex-col gap-3">
          <div>
            <Choice
              icon="profile"
              title={t("Créer mon profil", "Create my profile")}
              onClick={() => setWriting(!writing)}
              open={writing}
            >
              {t(
                "Quelques informations pour commencer ; vos expériences et votre formation ensuite, à votre rythme.",
                "A few details to begin; your experience and education next, at your own pace.",
              )}
            </Choice>
            {writing && <ProfileForm lang={lang} />}
          </div>
          <Choice
            icon="upload"
            title={t("Importer mon CV existant", "Import my existing CV")}
            onClick={() => setImporting(true)}
          >
            {t(
              "Collez le texte de votre CV : une IA le range dans votre profil, sans rien inventer. Vous vérifiez avant.",
              "Paste the text of your CV: an AI files it into your profile, without making anything up. You check first.",
            )}
          </Choice>
          <Choice
            icon="sparkles"
            busy={demoBusy}
            title={t("Essayer la démo", "Try the demo")}
            onClick={() => {
              if (demoBusy) return;
              setDemoBusy(true);
              startDemo(lang)
                .then(() => navigate("/"))
                .catch((error) => {
                  setDemoBusy(false);
                  toastError(error);
                });
            }}
          >
            {t(
              "Une recherche d'emploi imaginaire pour tout explorer. Elle s'efface en un clic quand vous commencez pour de vrai.",
              "An imaginary job search to explore everything. It clears in one click when you start for real.",
            )}
          </Choice>
        </div>

        <div className="mt-8 flex flex-wrap items-center gap-3 border-t border-line pt-6 text-ink-2">
          <span>
            {t(
              "Vous avez déjà une sauvegarde de Carnet ?",
              "Already have a Carnet backup?",
            )}
          </span>
          <RestoreButton />
        </div>
      </div>
      {importing && (
        <Suspense fallback={null}>
          <ImportCv
            open={importing}
            onClose={() => setImporting(false)}
            onImport={imported}
            returnTo="/welcome?import=1"
          />
        </Suspense>
      )}
    </PublicFrame>
  );
}
