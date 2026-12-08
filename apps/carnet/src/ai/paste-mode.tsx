/**
 * Unified copy/paste mode: works both inside the document editor (generating
 * a structured JSON prompt and importing proposed edits + offer summary) and
 * on any workspace page (copying the sanitized job-search state + request).
 */
import { cn } from "@carnet/core/cn";
import { type ReactNode, useState } from "react";
import { Icon } from "~/components/icons";
import { copyText, toast } from "~/components/overlays";
import { Button, Textarea } from "~/components/ui";
import { t, uiLang } from "~/i18n";
import { saveOffer } from "~/lib/actions";
import { takeAsk } from "~/lib/assistant";
import { docProfile } from "~/lib/docs";
import { getStore, now, useStore } from "~/lib/store";
import type { OfferSummary } from "~/lib/types";
import { usePathname } from "~/router";
import { BatchCard, Prose } from "./answer";
import type { EditorBridge } from "./assistant";
import type { BatchRecord } from "./chat";
import { Starters } from "./composer";
import { contextBlock, contextParts, workspaceParts } from "./context";
import { proposeBatch } from "./edits";
import styles from "./flows.module.css";
import { OfferLists } from "./offer-card";
import { pasteRequest, readOffer, readPasted, unifiedStarters } from "./prompt";

export function PasteMode({
  editor,
  onBack,
}: {
  editor?: EditorBridge;
  onBack: (() => void) | null;
}) {
  const store = useStore();
  const pathname = usePathname();
  const choices = unifiedStarters(
    store,
    pathname,
    editor
      ? {
          doc: editor.doc,
          application: editor.application,
          pagination: editor.pagination,
        }
      : undefined,
  );
  const [request, setRequest] = useState(() =>
    editor ? "" : (takeAsk() ?? ""),
  );
  const [answer, setAnswer] = useState("");
  const [error, setError] = useState("");
  const [result, setResult] = useState<{
    message: string;
    batch: BatchRecord;
    offer: OfferSummary | null;
  } | null>(null);
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    const lang = uiLang();
    const currentStore = getStore();
    const state = editor
      ? contextBlock(
          contextParts(
            editor.doc,
            docProfile(editor.doc, currentStore).profile,
            editor.application,
            editor.pagination,
            currentStore,
          ),
          {},
        ).text
      : contextBlock(workspaceParts(currentStore, pathname), {}).text;
    const text = pasteRequest({
      lang,
      state,
      request: request.trim() || choices[0]?.message || "",
      editorKind: editor?.doc.kind,
      canReadUrl: Boolean(
        editor?.application?.offerUrl && !editor.application.offer,
      ),
    });
    if (await copyText(text, t("ai.requestCopied"))) setCopied(true);
  };

  if (!editor) {
    return (
      <div className={styles.pasteScroll}>
        <p className={styles.mutedSm}>{t("ai.withChatgptClaudeGeminiOr")}</p>
        <Starters
          list={choices}
          onPick={(message) => {
            setRequest(message);
            setCopied(false);
          }}
          selected={request}
        />
        <Textarea
          value={request}
          onChange={(e) => {
            setRequest(e.target.value);
            setCopied(false);
          }}
          maxLength={2000}
          aria-label={t("ai.yourRequest")}
          placeholder={choices[0]?.message}
          className={styles.fullWidth}
        />
        <Button
          className={styles.selfStart}
          icon={copied ? "check" : "copy"}
          onClick={copy}
        >
          {copied ? t("ai.copied") : t("ai.copyRequest")}
        </Button>
        {onBack && (
          <Button
            variant="ghost"
            className={styles.selfStart}
            icon="arrowLeft"
            onClick={onBack}
          >
            {t("ai.backToConversation")}
          </Button>
        )}
      </div>
    );
  }

  const { doc, application } = editor;
  const read = () => {
    setError("");
    const parsed = readPasted(answer);
    if (!parsed.ok) return setError(parsed.error);
    const { proposals, errors } = proposeBatch(
      doc,
      editor.proposals,
      parsed.value.edits,
      application,
      "paste",
    );
    const offer =
      application && !application.offer
        ? readOffer(parsed.value.offer, "url")
        : null;
    if (!proposals.length && !parsed.value.message && !offer)
      return setError(errors[0] ?? t("ai.theAnswerProposesNoChange"));
    if (proposals.length)
      editor.onProposals([...editor.proposals, ...proposals]);
    setResult({
      message: parsed.value.message,
      batch: { proposals, errors, decisions: {} },
      offer,
    });
    setAnswer("");
  };

  const step = (n: number, title: ReactNode, body?: ReactNode) => (
    <li className={styles.stepRow}>
      <span className={styles.stepNum}>{n}</span>
      <div className={styles.stepBody}>
        <p className={styles.stepTitle}>{title}</p>
        {body}
      </div>
    </li>
  );

  const pendingIds = new Set(editor.proposals.map((p) => p.id));

  return (
    <div className={styles.pasteScrollEditor}>
      <p className={styles.mutedSm}>{t("ai.withChatgptClaudeGeminiOr2")}</p>
      <ol className={styles.steps}>
        {step(
          1,
          t("ai.yourRequest"),
          <>
            <div className={styles.mt2}>
              <Starters list={choices} onPick={setRequest} selected={request} />
            </div>
            <Textarea
              value={request}
              onChange={(e) => setRequest(e.target.value)}
              maxLength={2000}
              aria-label={t("ai.yourRequest")}
              placeholder={choices[0]?.message}
              className={styles.mt2Full}
            />
            <Button
              className={styles.mt2}
              icon={copied ? "check" : "copy"}
              onClick={copy}
            >
              {copied ? t("ai.copied") : t("ai.copyRequest")}
            </Button>
          </>,
        )}
        {step(2, t("ai.pasteItIntoYourAi"))}
        {step(
          3,
          t("ai.pasteTheAnswerHere"),
          <>
            <textarea
              value={answer}
              onChange={(e) => {
                setAnswer(e.target.value);
                setError("");
              }}
              rows={5}
              spellCheck={false}
              aria-label={t("ai.theAisAnswer")}
              placeholder='{ "message": "…", "edits": [ … ] }'
              className={cn(styles.jsonArea, styles.jsonAreaSpaced)}
            />
            {error && (
              <p className={cn(styles.errorBox, styles.errorBoxSpaced)}>
                <Icon name="warning" size="sm" className={styles.errorIcon} />
                {error}
              </p>
            )}
            <Button
              className={styles.mt2}
              variant="primary"
              icon="sparkles"
              disabled={!answer.trim() || editor.proposals.length > 0}
              onClick={read}
            >
              {t("ai.readTheAnswer")}
            </Button>
          </>,
        )}
      </ol>
      {result && (
        <div className={styles.resultStack}>
          {result.message && <Prose text={result.message} />}
          <BatchCard
            batch={result.batch}
            pendingIds={pendingIds}
            decisions={editor.decisions}
            onAccept={editor.onAccept}
            onReject={editor.onReject}
            onAcceptAll={editor.onAcceptAll}
          />
          {result.offer && application && (
            <div className={styles.pasteOfferCard}>
              <p className={styles.pasteOfferTitle}>
                {t("ai.theAiAlsoSummarisedThe")}
              </p>
              <OfferLists offer={result.offer} />
              <Button
                size="sm"
                className={styles.mt2}
                icon="check"
                onClick={() => {
                  saveOffer(application.id, {
                    ...(result.offer as OfferSummary),
                    savedAt: now(),
                  });
                  setResult({ ...result, offer: null });
                  toast(t("ai.offerSummarySaved"));
                }}
              >
                {t("ai.saveTheSummary")}
              </Button>
            </div>
          )}
        </div>
      )}
      {onBack && (
        <Button
          variant="ghost"
          className={styles.selfStart}
          icon="arrowLeft"
          onClick={onBack}
        >
          {t("ai.backToConversation")}
        </Button>
      )}
    </div>
  );
}
