import { useEffect, useState, useSyncExternalStore } from "react";
import { t, uiLang } from "~/i18n";
import { createApplication } from "~/lib/actions";
import { today } from "~/lib/dates";
import type { ApplicationKind, Lang } from "~/lib/types";
import { navigate } from "~/router";
import { DateField } from "./date-field";
import { Icon } from "./icons";
import { attempt, Dialog, toast } from "./overlays";
import {
  Button,
  ChannelSelect,
  Checkbox,
  Field,
  Input,
  Segmented,
  Textarea,
} from "./ui";

export interface NewApplicationPrefill {
  company?: string;
  position?: string;
  location?: string;
  contact?: string;
  description?: string;
  kind?: ApplicationKind;
}

// One dialog, in the shell, that any page can open.
let opened = false;
let pendingPrefill: NewApplicationPrefill | null = null;
const listeners = new Set<() => void>();
function setOpened(next: boolean) {
  opened = next;
  for (const listener of listeners) listener();
}

export const openNewApplication = () => {
  pendingPrefill = null;
  setOpened(true);
};

export const openNewApplicationWith = (prefill: NewApplicationPrefill) => {
  pendingPrefill = prefill;
  setOpened(true);
};

/** Four fields to start; the rest can wait. */
export function NewApplicationDialog({ companies }: { companies: string[] }) {
  const open = useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => opened,
  );
  // It closes with the frame (Back to the editor, say), which loses the form.
  useEffect(() => () => setOpened(false), []);
  const [company, setCompany] = useState("");
  const [position, setPosition] = useState("");
  const [offerUrl, setOfferUrl] = useState("");
  const [kind, setKind] = useState<ApplicationKind>("offer");
  const [sent, setSent] = useState(false);
  const [appliedOn, setAppliedOn] = useState(today());
  const [more, setMore] = useState(false);
  const [location, setLocation] = useState("");
  const [contact, setContact] = useState("");
  const [channel, setChannel] = useState("");
  const [lang, setLang] = useState<Lang>(uiLang());
  const [description, setDescription] = useState("");

  const reset = () => {
    setCompany("");
    setPosition("");
    setOfferUrl("");
    setKind("offer");
    setSent(false);
    setAppliedOn(today());
    setMore(false);
    setLocation("");
    setContact("");
    setChannel("");
    setLang(uiLang());
    setDescription("");
  };

  useEffect(() => {
    if (!open) return;
    setLang(uiLang());
    const p = pendingPrefill;
    if (p) {
      pendingPrefill = null;
      if (p.company) setCompany(p.company);
      if (p.position) setPosition(p.position);
      if (p.kind) setKind(p.kind);
      if (p.location) setLocation(p.location);
      if (p.contact) setContact(p.contact);
      if (p.description) setDescription(p.description);
      if (p.location || p.contact || p.description) setMore(true);
    }
  }, [open]);

  const close = () => {
    reset();
    setOpened(false);
  };

  const submit = () =>
    attempt(() => {
      const applied = sent ? appliedOn.trim() || today() : "";
      const id = createApplication({
        company,
        position,
        offerUrl,
        kind,
        location,
        contact,
        channel,
        lang,
        description,
        appliedOn: applied,
      });
      close();
      toast(
        applied
          ? t("Candidature enregistrée", "Application saved")
          : t(
              "Candidature créée, en préparation",
              "Application created, being prepared",
            ),
      );
      navigate(`/applications/${id}`);
    });

  return (
    <Dialog
      sheet
      open={open}
      onClose={close}
      title={t("Nouvelle candidature", "New application")}
      description={t(
        "L'essentiel suffit : le reste se complète ensuite.",
        "The essentials are enough: the rest can be filled in later.",
      )}
      footer={
        <>
          <Button variant="ghost" onClick={close}>
            {t("Annuler", "Cancel")}
          </Button>
          <Button variant="primary" disabled={!company.trim()} onClick={submit}>
            {sent ? t("Enregistrer", "Save") : t("Créer", "Create")}
          </Button>
        </>
      }
    >
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (company.trim()) submit();
        }}
      >
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label={t("Entreprise", "Company")}>
            <Input
              autoFocus
              value={company}
              list="known-companies"
              placeholder={t("Nom usuel", "Usual name")}
              onChange={(e) => setCompany(e.target.value)}
            />
            <datalist id="known-companies">
              {companies.map((c) => (
                <option key={c} value={c} />
              ))}
            </datalist>
          </Field>
          <Field label={t("Poste", "Position")} optional>
            <Input
              value={position}
              placeholder={t("Intitulé de l'offre", "Job title")}
              onChange={(e) => setPosition(e.target.value)}
            />
          </Field>
        </div>
        <Field label={t("Lien de l'offre", "Link to the offer")} optional>
          <Input
            value={offerUrl}
            type="text"
            inputMode="url"
            placeholder="https://…"
            onChange={(e) => setOfferUrl(e.target.value)}
          />
        </Field>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Segmented
            label={t("Type de candidature", "Application type")}
            value={kind}
            onChange={setKind}
            options={[
              { value: "offer", label: t("Offre", "Offer") },
              { value: "spontaneous", label: t("Spontanée", "Speculative") },
              { value: "agency", label: t("Agence", "Agency") },
            ]}
          />
          <Segmented
            label={t("Langue de la candidature", "Application language")}
            value={lang}
            onChange={setLang}
            size="sm"
            options={[
              {
                value: "fr",
                label: "FR",
                title: t("Candidature en français", "Application in French"),
              },
              {
                value: "en",
                label: "EN",
                title: t("Candidature en anglais", "Application in English"),
              },
            ]}
          />
        </div>
        <div className="rounded-lg bg-sunken px-3 py-2.5">
          <Checkbox
            checked={sent}
            onChange={setSent}
            label={t("Je l'ai déjà envoyée", "I already sent it")}
          />
          {sent && (
            <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field label={t("Envoyée le", "Sent on")}>
                <DateField
                  value={appliedOn}
                  onChange={setAppliedOn}
                  prefer="past"
                />
              </Field>
              <Field label={t("Par", "Through")}>
                <ChannelSelect value={channel} onChange={setChannel} />
              </Field>
            </div>
          )}
        </div>
        <button
          type="button"
          onClick={() => setMore(!more)}
          className="flex items-center gap-1 self-start text-sm text-ink-2 hover:text-ink"
        >
          <Icon name={more ? "chevronDown" : "chevronRight"} size="sm" />
          {t("Plus de détails", "More details")}
        </button>
        {more && (
          <div className="flex flex-col gap-3">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field label={t("Lieu", "Location")}>
                <Input
                  value={location}
                  placeholder={t("Ville", "City")}
                  onChange={(e) => setLocation(e.target.value)}
                />
              </Field>
              <Field label={t("Contact", "Contact")}>
                <Input
                  value={contact}
                  placeholder={t("ex. Mme Dupont (RH)", "e.g. Ms Smith (HR)")}
                  onChange={(e) => setContact(e.target.value)}
                />
              </Field>
            </div>
            {!sent && (
              <Field label={t("Canal prévu", "Planned channel")}>
                <ChannelSelect value={channel} onChange={setChannel} />
              </Field>
            )}
            <Field
              label={t("Description", "Description")}
              hint={t(
                "Le poste en une ou deux phrases : ce que l'on y fait.",
                "The job in one or two sentences: what it involves.",
              )}
            >
              <Textarea
                value={description}
                rows={2}
                className="max-h-40"
                onChange={(e) => setDescription(e.target.value)}
              />
            </Field>
          </div>
        )}
        <button type="submit" hidden />
      </form>
    </Dialog>
  );
}
