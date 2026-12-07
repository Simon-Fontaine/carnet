/**
 * "Importer mon CV existant": the text of a CV becomes a Carnet profile. The
 * AI only puts what the CV says into Carnet's format; the result is checked
 * against the profile schema and shown before anything is saved. Enforces
 * the first-use privacy notice, warns before sending, strips e-mail/phone
 * locally (preserving them across OpenRouter OAuth redirects), and clears the
 * tab draft synchronously on import.
 */
import type { Profile } from "@carnet/core/profile";
import { tr } from "@carnet/core/text";
import { useEffect, useRef, useState } from "react";
import { Icon } from "~/components/icons";
import { Dialog, toast } from "~/components/overlays";
import { Button, Spinner, Textarea } from "~/components/ui";
import { t, uiLang, useUiLang } from "~/i18n";
import { complete } from "./chat";
import { keyOf, startOpenRouter, useConnection } from "./connection";
import { Notice } from "./frame";
import {
  clearImportSession,
  cvBlock,
  importCvRules,
  pasteImportRequest,
  readImportDraft,
  readImportedProfile,
  readKeptContact,
  saveImportDraft,
  saveKeptContact,
} from "./import-cv-parse";
import { type StrippedCvContact, stripCvContact } from "./privacy";
import {
  costOf,
  formatCost,
  modelLabel,
  providers,
  type Usage,
} from "./providers";

export { repairProfile } from "./import-cv-parse";

function Preview({
  profile,
  costText,
}: {
  profile: Profile;
  costText?: string;
}) {
  const lang = uiLang();
  const city = tr(profile.contact.location?.city, lang);
  return (
    <div className="flex flex-col gap-3 rounded-lg border border-line p-4">
      <div>
        <p className="text-lg font-semibold">{profile.name}</p>
        {tr(profile.headline, lang) && (
          <p className="text-ink-2">{tr(profile.headline, lang)}</p>
        )}
        <p className="mt-1 text-sm text-ink-3">
          {[profile.contact.email, profile.contact.phone, city]
            .filter(Boolean)
            .join(" · ")}
        </p>
      </div>
      <ul className="flex flex-col gap-2 text-sm">
        {profile.sections.map((s) => (
          <li key={s.id}>
            <span className="font-medium">{tr(s.title, lang)}</span>
            <span className="text-ink-3">
              {" · "}
              {s.kind === "entries"
                ? s.entries
                    .slice(0, 4)
                    .map((e) => tr(e.title, lang))
                    .join(", ") + (s.entries.length > 4 ? "…" : "")
                : s.kind === "skills"
                  ? s.groups.map((g) => tr(g.name, lang)).join(", ")
                  : t("ai.text2")}
            </span>
          </li>
        ))}
      </ul>
      {costText && <p className="text-xs text-ink-3">{costText}</p>}
    </div>
  );
}

export function ImportCv({
  open,
  onClose,
  onImport,
  returnTo,
}: {
  open: boolean;
  onClose: () => void;
  onImport: (profile: Profile) => void;
  /** Where OpenRouter's sign-in comes back to, to carry on here. */
  returnTo: string;
}) {
  const lang = useUiLang();
  const connection = useConnection();
  const active = connection.active;
  const noticed = connection.prefs.noticeSeen;
  const [text, setText] = useState(readImportDraft);
  const [keptContact, setKeptContact] =
    useState<StrippedCvContact>(readKeptContact);
  const [mode, setMode] = useState<"ai" | "paste">("ai");
  const [answer, setAnswer] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [profile, setProfile] = useState<Profile | null>(null);
  const [usage, setUsage] = useState<Usage | undefined>();
  const controller = useRef<AbortController | null>(null);
  useEffect(() => () => controller.current?.abort(), []);
  useEffect(() => saveImportDraft(text), [text]);
  useEffect(() => saveKeptContact(keptContact), [keptContact]);
  const useAi = mode === "ai" && active;
  const enough = text.trim().length >= 80;

  const close = () => {
    controller.current?.abort();
    setBusy(false);
    onClose();
  };

  const stripLocal = () => {
    const res = stripCvContact(text);
    if (!res.removedCount) {
      toast(t("ai.import.nothingToStrip"));
      return;
    }
    setText(res.cleaned);
    setKeptContact((prev) => ({
      email: res.extracted.email ?? prev.email,
      phone: res.extracted.phone ?? prev.phone,
    }));
    toast(t("ai.import.contactStripped"));
  };

  const runAi = async () => {
    if (!active || !noticed) return;
    const key = keyOf(active.provider);
    if (!key) return;
    setError("");
    setUsage(undefined);
    setBusy(true);
    const abort = new AbortController();
    controller.current = abort;
    try {
      const result = await complete(
        { ...active, key },
        importCvRules,
        `Convert this CV:\n${cvBlock(text)}`,
        abort.signal,
      );
      setUsage(result.usage);
      const read = readImportedProfile(result.text, keptContact);
      if ("error" in read) setError(read.error);
      else setProfile(read.profile);
    } catch (e) {
      if (!abort.signal.aborted)
        setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(pasteImportRequest(text));
      toast(t("ai.requestCopied"));
    } catch {
      setError(t("overlays.theClipboardIsntAvailable"));
    }
  };

  const cost =
    usage && active ? costOf(active.provider, active.model, usage) : undefined;
  const costText =
    cost !== undefined && active
      ? `${modelLabel(active.provider, active.model)} · ${formatCost(cost, lang)}`
      : undefined;

  const footer = profile ? (
    <>
      <Button variant="ghost" onClick={() => setProfile(null)}>
        {t("ai.startAgain")}
      </Button>
      <Button
        variant="primary"
        icon="check"
        onClick={() => {
          // Clear sessionStorage synchronously before onImport unmounts the dialog.
          clearImportSession();
          setText("");
          setAnswer("");
          setKeptContact({});
          setProfile(null);
          onImport(profile);
        }}
      >
        {t("ai.useThisProfile")}
      </Button>
    </>
  ) : useAi ? (
    <>
      <Button variant="ghost" onClick={close}>
        {t("common.cancel")}
      </Button>
      <Button
        variant="primary"
        icon="sparkles"
        busy={busy}
        disabled={!enough || busy || !noticed}
        onClick={runAi}
      >
        {t("ai.formatWith", {
          model: modelLabel(active.provider, active.model),
        })}
      </Button>
    </>
  ) : (
    <>
      <Button variant="ghost" onClick={close}>
        {t("common.cancel")}
      </Button>
      <Button
        variant="primary"
        disabled={!answer.trim()}
        onClick={() => {
          const read = readImportedProfile(answer, keptContact);
          if ("error" in read) setError(read.error);
          else setProfile(read.profile);
        }}
      >
        {t("ai.readTheAnswer")}
      </Button>
    </>
  );

  return (
    <Dialog
      sheet
      open={open}
      onClose={close}
      width="lg"
      title={
        profile ? t("ai.yourProfileFromYourCv") : t("ai.importMyExistingCv")
      }
      description={
        profile ? t("ai.readItThroughYouCan") : t("ai.openYourCvPdfOr")
      }
      footer={footer}
    >
      {profile ? (
        <Preview profile={profile} costText={costText} />
      ) : (
        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap items-start justify-between gap-2 rounded-md border border-line bg-sunken/60 px-3 py-2.5 text-sm">
            <p className="flex min-w-0 flex-1 items-start gap-2 text-ink-2">
              <Icon
                name="lock"
                size="sm"
                className="mt-0.5 shrink-0 text-ink-3"
              />
              <span>{t("ai.import.privacyWarning")}</span>
            </p>
            {text.trim().length > 0 && (
              <Button size="sm" variant="ghost" onClick={stripLocal}>
                {t("ai.import.stripContact")}
              </Button>
            )}
          </div>
          <Textarea
            value={text}
            onChange={(e) => {
              const next = e.target.value;
              setText(next);
              if (!next.trim()) setKeptContact({});
              setError("");
            }}
            maxLength={30000}
            aria-label={t("ai.textOfYourCv")}
            placeholder={t("ai.pasteTheTextOfYour")}
            className="max-h-72 min-h-40 w-full"
          />
          {text.trim().length > 0 && !enough && (
            <p className="text-sm text-ink-3">
              {t("ai.pasteTheFullTextOf", { length: text.trim().length })}
            </p>
          )}
          {useAi && !noticed && <Notice target={{ ...active, key: "" }} />}
          {useAi ? (
            <p className="text-sm text-ink-3">
              {t("ai.theTextGoesStraightFrom", {
                label: providers[active.provider].label,
              })}
              <button
                type="button"
                className="text-accent underline-offset-2 hover:underline"
                onClick={() => setMode("paste")}
              >
                {t("ai.useAnotherAiByCopy")}
              </button>
            </p>
          ) : (
            <ol className="flex flex-col gap-3 text-sm">
              <li className="flex flex-wrap items-center gap-2">
                <span className="font-medium">1.</span>
                <Button size="sm" icon="copy" disabled={!enough} onClick={copy}>
                  {t("ai.copyRequest")}
                </Button>
                <span className="text-ink-2">
                  {t("ai.thenPasteItIntoChatgpt")}
                </span>
              </li>
              <li className="flex flex-col gap-1.5">
                <span>
                  <span className="font-medium">2.</span>{" "}
                  {t("ai.pasteItsWholeAnswerHere")}
                </span>
                <textarea
                  value={answer}
                  onChange={(e) => {
                    setAnswer(e.target.value);
                    setError("");
                  }}
                  rows={4}
                  spellCheck={false}
                  aria-label={t("ai.theAisAnswer")}
                  placeholder='{ "format": "carnet-profile", … }'
                  className="w-full resize-y rounded-md border border-line bg-surface px-2.5 py-2 font-mono text-sm shadow-sm focus:border-accent focus:ring-2 focus:ring-accent/25 focus:outline-none"
                />
              </li>
              {!active && (
                <li className="text-ink-3">
                  {t("ai.orWithoutCopyAndPaste")}
                  <button
                    type="button"
                    className="text-accent underline-offset-2 hover:underline"
                    onClick={() => {
                      // Persist draft + stripped contact synchronously before leaving the page.
                      saveImportDraft(text);
                      saveKeptContact(keptContact);
                      void startOpenRouter("saved", returnTo).catch((e) =>
                        setError(e instanceof Error ? e.message : String(e)),
                      );
                    }}
                  >
                    {t("ai.signInWithOpenrouter2")}
                  </button>
                  {t("ai.paidAsYouGo")}
                </li>
              )}
              {active && (
                <li>
                  <button
                    type="button"
                    className="text-accent underline-offset-2 hover:underline"
                    onClick={() => setMode("ai")}
                  >
                    {t("ai.backTo", {
                      label: providers[active.provider].label,
                    })}
                  </button>
                </li>
              )}
            </ol>
          )}
          {busy && (
            <p
              className="flex items-center gap-2 text-sm text-ink-2"
              role="status"
            >
              <Spinner />
              {t("ai.formattingYourCvAboutA")}
            </p>
          )}
          {error && (
            <p
              role="alert"
              className="flex items-start gap-2 rounded-md bg-red-soft px-3 py-2 text-sm text-red"
            >
              <Icon name="warning" size="sm" className="mt-0.5 shrink-0" />
              {error}
            </p>
          )}
        </div>
      )}
    </Dialog>
  );
}
