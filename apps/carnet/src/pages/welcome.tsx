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
  useEffect,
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
    profile.headline = title ? { [lang]: title } : "";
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
        toast(t("welcome.yourNotebookIsReadyNow"), { duration: 8000 });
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
      <Field label={t("welcome.fullName")}>
        <Input
          value={name}
          onChange={(e) => setName(e.target.value)}
          required
          maxLength={100}
          autoComplete="name"
        />
      </Field>
      <Field
        label={t("welcome.headline")}
        optional
        hint={t("welcome.theJobYoureLookingFor")}
      >
        <Input
          value={headline}
          onChange={(e) => setHeadline(e.target.value)}
          maxLength={120}
          placeholder={t("welcome.eGAccountantWebDeveloper")}
        />
      </Field>
      <Field label={t("common.email")} optional>
        <Input
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          maxLength={200}
          autoComplete="email"
        />
      </Field>
      <Field label={t("common.phone")} optional>
        <Input
          type="tel"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          maxLength={40}
          autoComplete="tel"
        />
      </Field>
      <Field label={t("common.city")} optional>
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
          {t("welcome.createMyNotebook")}
        </Button>
      </div>
    </form>
  );
}

export default function Welcome() {
  const lang = useUiLang();
  const params = useSearchParams();
  // Back from OpenRouter's sign-in during an import: open once and clear ?import=1.
  const returnImport = params.get("import") === "1";
  const [importing, setImporting] = useState(returnImport);
  useEffect(() => {
    if (returnImport) navigate("/welcome", { replace: true });
  }, [returnImport]);
  const [writing, setWriting] = useState(false);
  const [demoBusy, setDemoBusy] = useState(false);

  const imported = (profile: Profile) =>
    startWith(profile, uiLang())
      .then(() => {
        setImporting(false);
        navigate("/profile");
        toast(t("welcome.profileCreatedFromYourCv"), { duration: 8000 });
      })
      .catch(toastError);

  return (
    <PublicFrame>
      <div className="mx-auto max-w-2xl px-4 pt-6 pb-16 sm:px-6 md:pt-12">
        <h1 className="font-display text-3xl font-semibold tracking-tight">
          {t("welcome.welcomeToCarnet")}
        </h1>
        <p className="mt-3 flex items-start gap-2 text-md text-ink-2">
          <Icon name="lock" className="mt-0.5 shrink-0 text-green" />
          <span>
            <strong className="text-ink">
              {t("welcome.yourDataStaysOnYour")}
            </strong>{" "}
            {t("welcome.carnetStoresItInThis")}
          </span>
        </p>

        <h2 className="mt-10 font-semibold">
          {t("welcome.howWouldYouLikeTo")}
        </h2>
        <div className="mt-3 flex flex-col gap-3">
          <div>
            <Choice
              icon="profile"
              title={t("welcome.createMyProfile")}
              onClick={() => setWriting(!writing)}
              open={writing}
            >
              {t("welcome.aFewDetailsToBegin")}
            </Choice>
            {writing && <ProfileForm lang={lang} />}
          </div>
          <Choice
            icon="upload"
            title={t("welcome.importMyExistingCv")}
            onClick={() => setImporting(true)}
          >
            {t("welcome.pasteTheTextOfYour")}
          </Choice>
          <Choice
            icon="sparkles"
            busy={demoBusy}
            title={t("welcome.tryTheDemo")}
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
            {t("welcome.anImaginaryJobSearchTo")}
          </Choice>
        </div>

        <div className="mt-8 flex flex-wrap items-center gap-3 border-t border-line pt-6 text-ink-2">
          <span>{t("welcome.alreadyHaveACarnetBackup")}</span>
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
