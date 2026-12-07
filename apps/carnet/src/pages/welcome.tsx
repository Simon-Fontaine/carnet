/**
 * /welcome — the first start. Two main ways in (import an existing CV, or
 * a profile in a few fields), then quieter ones: the demo, a backup to
 * restore, a sync folder to pick up from.
 */
import { cn } from "@carnet/core/cn";
import { emptyProfile, type Profile } from "@carnet/core/profile";
import {
  type FormEvent,
  lazy,
  type ReactNode,
  Suspense,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import { Icon, type IconName } from "~/components/icons";
import { InfoPopover } from "~/components/info-popover";
import { toast, toastError } from "~/components/overlays";
import { PhoneField } from "~/components/phone-field";
import { PublicFrame } from "~/components/public-frame";
import {
  chooseFolder,
  FolderDataDialog,
  type PickedFolder,
  RestoreButton,
} from "~/components/restore";
import { Badge, Button, Field, Input, Spinner } from "~/components/ui";
import { type Lang, t, uiLang, useUiLang } from "~/i18n";
import { startWith } from "~/lib/actions";
import { startDemo } from "~/lib/demo";
import { connectFolder, syncSupported } from "~/lib/sync";
import { navigate, useSearchParams } from "~/router";
import styles from "./welcome.module.css";

const ImportCv = lazy(() =>
  import("~/ai/import-cv").then((m) => ({ default: m.ImportCv })),
);

/** One of the two main ways in: a large card. */
function Path({
  icon,
  title,
  badge,
  children,
  onClick,
  primary = false,
  expanded,
  controls,
}: {
  icon: IconName;
  title: string;
  badge?: string;
  children: ReactNode;
  onClick: () => void;
  primary?: boolean;
  expanded?: boolean;
  controls?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-expanded={expanded}
      aria-controls={expanded ? controls : undefined}
      className={cn(styles.path, primary && styles.pathPrimary)}
    >
      <span className={styles.pathTop}>
        <span className={styles.pathIcon}>
          <Icon name={icon} />
        </span>
        {badge && (
          <Badge tone="accent" className={styles.pathBadge}>
            {badge}
          </Badge>
        )}
      </span>
      <span className={styles.pathTitle}>
        {title}
        <Icon
          name={
            expanded === undefined
              ? "arrowRight"
              : expanded
                ? "chevronDown"
                : "chevronRight"
          }
          size="sm"
          className={styles.pathArrow}
        />
      </span>
      <span className={styles.pathDesc}>{children}</span>
    </button>
  );
}

/** One of the quieter ways in: a single line. */
function Option({
  icon,
  title,
  hint,
  onClick,
  busy = false,
}: {
  icon: IconName;
  title: string;
  hint: string;
  onClick: () => void;
  busy?: boolean;
}) {
  return (
    <button
      type="button"
      disabled={busy}
      onClick={onClick}
      className={styles.option}
    >
      <span className={styles.optionIcon}>
        {busy ? <Spinner /> : <Icon name={icon} size="sm" />}
      </span>
      <span className={styles.optionBody}>
        <span className={styles.optionTitle}>{title}</span>
        <span className={styles.optionHint}>{hint}</span>
      </span>
      <Icon name="chevronRight" size="sm" className={styles.optionChevron} />
    </button>
  );
}

/** The few fields that start a profile; the rest is written in Profil. */
function ProfileForm({ id, lang }: { id: string; lang: Lang }) {
  const [name, setName] = useState("");
  const [headline, setHeadline] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const phoneId = useId();
  const [city, setCity] = useState("");
  const [busy, setBusy] = useState(false);
  const form = useRef<HTMLFormElement>(null);

  // Opened on purpose: straight to the first field.
  useEffect(() => {
    form.current?.querySelector("input")?.focus();
  }, []);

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
    <form ref={form} id={id} onSubmit={submit} className={styles.form}>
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

/** Pick up from a sync folder another browser or computer fills. */
function FolderOption() {
  const [picked, setPicked] = useState<PickedFolder | null>(null);
  const [busy, setBusy] = useState("");

  const choose = async () => {
    setBusy("choose");
    try {
      const result = await chooseFolder();
      if (result?.existing) setPicked(result);
      else if (result)
        toast(t("welcome.thisFolderHoldsNoCarnet"), { duration: 10_000 });
    } catch (error) {
      toastError(error);
    }
    setBusy("");
  };

  const take = async () => {
    if (!picked) return;
    setBusy("folder");
    try {
      await connectFolder(picked, "folder");
      setPicked(null);
      navigate("/");
      toast(t("settings.theFoldersDataWasRestored"));
    } catch (error) {
      toastError(error);
    }
    setBusy("");
  };

  return (
    <>
      <Option
        icon="folder"
        title={t("welcome.openASyncFolder")}
        hint={t("welcome.pickUpWhereAnotherBrowser")}
        busy={busy === "choose"}
        onClick={() => void choose()}
      />
      <FolderDataDialog
        picked={picked}
        busy={busy}
        onClose={() => setPicked(null)}
        onKeep={() => void take()}
      />
    </>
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
  const formId = useId();
  const otherId = useId();

  const imported = (profile: Profile) =>
    startWith(profile, uiLang())
      .then(() => {
        setImporting(false);
        navigate("/profile");
        toast(t("welcome.profileCreatedFromYourCv"), { duration: 8000 });
      })
      .catch(toastError);

  const demo = () => {
    if (demoBusy) return;
    setDemoBusy(true);
    startDemo(lang)
      .then(() => navigate("/"))
      .catch((error) => {
        setDemoBusy(false);
        toastError(error);
      });
  };

  return (
    <PublicFrame>
      <div className={styles.wrap}>
        <h1 className={styles.title}>{t("welcome.welcomeToCarnet")}</h1>
        <div className={styles.lead}>
          <p>{t("welcome.chooseHowToBegin")}</p>
          <InfoPopover
            inline
            align="start"
            label={t("welcome.aboutYourData")}
            title={t("welcome.yourDataStaysOnYour")}
          >
            <p>{t("welcome.carnetStoresItInThis")}</p>
          </InfoPopover>
        </div>

        <div className={styles.paths}>
          <Path
            primary
            icon="upload"
            title={t("welcome.importMyExistingCv")}
            badge={t("welcome.fastest")}
            onClick={() => setImporting(true)}
          >
            {t("welcome.pasteItsTextAnAi")}
          </Path>
          <Path
            icon="profile"
            title={t("welcome.createMyProfile")}
            expanded={writing}
            controls={formId}
            onClick={() => setWriting(!writing)}
          >
            {t("welcome.nameHeadlineContactDetailsThe")}
          </Path>
        </div>
        {writing && <ProfileForm id={formId} lang={lang} />}

        <section className={styles.other} aria-labelledby={otherId}>
          <h2 id={otherId} className={styles.otherHeading}>
            {t("welcome.otherOptions")}
          </h2>
          <ul className={styles.options}>
            <li>
              <Option
                icon="sparkles"
                title={t("welcome.exploreTheDemo")}
                hint={t("welcome.aFictionalJobSearchCleared")}
                busy={demoBusy}
                onClick={demo}
              />
            </li>
            <li>
              <RestoreButton
                trigger={(choose, busy) => (
                  <Option
                    icon="restore"
                    title={t("restore.restoreABackup")}
                    hint={t("welcome.aZipOrJsonFile")}
                    busy={busy}
                    onClick={choose}
                  />
                )}
              />
            </li>
            {syncSupported() && (
              <li>
                <FolderOption />
              </li>
            )}
          </ul>
        </section>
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
