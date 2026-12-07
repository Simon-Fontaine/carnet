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
  useId,
  useState,
} from "react";
import { Icon, type IconName } from "~/components/icons";
import { toast, toastError } from "~/components/overlays";
import { PhoneField } from "~/components/phone-field";
import { PublicFrame } from "~/components/public-frame";
import { RestoreButton } from "~/components/restore";
import { Button, Field, Input, Spinner } from "~/components/ui";
import { type Lang, t, uiLang, useUiLang } from "~/i18n";
import { startWith } from "~/lib/actions";
import { startDemo } from "~/lib/demo";
import { navigate, useSearchParams } from "~/router";
import styles from "./welcome.module.css";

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
      className={styles.choice}
    >
      <span className={styles.choiceIcon}>
        {busy ? <Spinner /> : <Icon name={icon} />}
      </span>
      <span className={styles.choiceBody}>
        <span className={styles.choiceTitle}>{title}</span>
        <span className={styles.choiceDesc}>{children}</span>
      </span>
      <Icon
        name={open ? "chevronDown" : "chevronRight"}
        className={styles.choiceChevron}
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
  const phoneId = useId();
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
    <form onSubmit={submit} className={styles.form}>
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
      <Field label={t("common.phone")} optional htmlFor={phoneId}>
        <PhoneField id={phoneId} value={phone} onChange={setPhone} />
      </Field>
      <Field label={t("common.city")} optional>
        <Input
          value={city}
          onChange={(e) => setCity(e.target.value)}
          maxLength={80}
          autoComplete="address-level2"
        />
      </Field>
      <div className={styles.formActions}>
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
      <div className={styles.wrap}>
        <h1 className={styles.title}>{t("welcome.welcomeToCarnet")}</h1>
        <p className={styles.privacyNote}>
          <Icon name="lock" className={styles.privacyIcon} />
          <span>
            <strong>{t("welcome.yourDataStaysOnYour")}</strong>{" "}
            {t("welcome.carnetStoresItInThis")}
          </span>
        </p>

        <h2 className={styles.subheading}>{t("welcome.howWouldYouLikeTo")}</h2>
        <div className={styles.choices}>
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

        <div className={styles.restoreRow}>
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
