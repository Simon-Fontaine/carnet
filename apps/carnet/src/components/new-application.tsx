import { profileLanguages } from "@carnet/core/profile";
import { useEffect, useState, useSyncExternalStore } from "react";
import { t, uiLang } from "~/i18n";
import { createApplication } from "~/lib/actions";
import { today } from "~/lib/dates";
import { useStore } from "~/lib/store";
import type { ApplicationKind, Lang } from "~/lib/types";
import { navigate } from "~/router";
import { DateField } from "./date-field";
import { Icon } from "./icons";
import { LangPicker } from "./lang-select";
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
  const store = useStore();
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
          ? t("newApplication.applicationSaved")
          : t("newApplication.applicationCreatedBeingPrepared"),
      );
      navigate(`/applications/${id}`);
    });

  return (
    <Dialog
      sheet
      open={open}
      onClose={close}
      title={t("common.newApplication")}
      description={t("newApplication.theEssentialsAreEnoughThe")}
      footer={
        <>
          <Button variant="ghost" onClick={close}>
            {t("common.cancel")}
          </Button>
          <Button variant="primary" disabled={!company.trim()} onClick={submit}>
            {sent ? t("common.save") : t("newApplication.create")}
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
          <Field label={t("report.doc.col.company")}>
            <Input
              autoFocus
              value={company}
              list="known-companies"
              placeholder={t("newApplication.usualName")}
              onChange={(e) => setCompany(e.target.value)}
            />
            <datalist id="known-companies">
              {companies.map((c) => (
                <option key={c} value={c} />
              ))}
            </datalist>
          </Field>
          <Field label={t("report.doc.col.position")} optional>
            <Input
              value={position}
              placeholder={t("newApplication.jobTitle")}
              onChange={(e) => setPosition(e.target.value)}
            />
          </Field>
        </div>
        <Field label={t("newApplication.linkToTheOffer")} optional>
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
            label={t("newApplication.applicationType")}
            value={kind}
            onChange={setKind}
            options={[
              { value: "offer", label: t("vocab.kind.offer.short") },
              {
                value: "spontaneous",
                label: t("vocab.kind.spontaneous.short"),
              },
              { value: "agency", label: t("newApplication.agency") },
            ]}
          />
          <LangPicker
            compact
            label={t("newApplication.applicationLanguage")}
            value={lang}
            options={profileLanguages(store.profile)}
            onChange={setLang}
          />
        </div>
        <div className="rounded-lg bg-sunken px-3 py-2.5">
          <Checkbox
            checked={sent}
            onChange={setSent}
            label={t("newApplication.iAlreadySentIt")}
          />
          {sent && (
            <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field label={t("common.sentOn")}>
                <DateField
                  value={appliedOn}
                  onChange={setAppliedOn}
                  prefer="past"
                />
              </Field>
              <Field label={t("common.through")}>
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
          {t("newApplication.moreDetails")}
        </button>
        {more && (
          <div className="flex flex-col gap-3">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field label={t("report.doc.col.location")}>
                <Input
                  value={location}
                  placeholder={t("common.city")}
                  onChange={(e) => setLocation(e.target.value)}
                />
              </Field>
              <Field label={t("report.doc.col.contact")}>
                <Input
                  value={contact}
                  placeholder={t("newApplication.eGMsSmithHr")}
                  onChange={(e) => setContact(e.target.value)}
                />
              </Field>
            </div>
            {!sent && (
              <Field label={t("newApplication.plannedChannel")}>
                <ChannelSelect value={channel} onChange={setChannel} />
              </Field>
            )}
            <Field
              label={t("common.description")}
              hint={t("newApplication.theJobInOneOr")}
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
