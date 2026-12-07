/**
 * Unified copy/paste mode: works both inside the document editor (generating
 * a structured JSON prompt and importing proposed edits + offer summary) and
 * on any workspace page (copying the sanitized job-search state + request).
 */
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
      <div className="scrollbar-thin flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-4">
        <p className="text-sm text-ink-2">
          {t("ai.withChatgptClaudeGeminiOr")}
        </p>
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
          className="w-full"
        />
        <Button
          className="self-start"
          icon={copied ? "check" : "copy"}
          onClick={copy}
        >
          {copied ? t("ai.copied") : t("ai.copyRequest")}
        </Button>
        {onBack && (
          <Button
            variant="ghost"
            className="self-start"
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
    <li className="flex gap-3">
      <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-accent-soft text-sm font-semibold text-accent">
        {n}
      </span>
      <div className="min-w-0 flex-1">
        <p className="font-medium">{title}</p>
        {body}
      </div>
    </li>
  );

  const pendingIds = new Set(editor.proposals.map((p) => p.id));

  return (
    <div className="scrollbar-thin flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4 py-4">
      <p className="text-sm text-ink-2">{t("ai.withChatgptClaudeGeminiOr2")}</p>
      <ol className="flex flex-col gap-5">
        {step(
          1,
          t("ai.yourRequest"),
          <>
            <div className="mt-2">
              <Starters list={choices} onPick={setRequest} selected={request} />
            </div>
            <Textarea
              value={request}
              onChange={(e) => setRequest(e.target.value)}
              maxLength={2000}
              aria-label={t("ai.yourRequest")}
              placeholder={choices[0]?.message}
              className="mt-2 w-full"
            />
            <Button
              className="mt-2"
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
              className="mt-2 w-full resize-y rounded-md border border-line bg-surface px-2.5 py-2 font-mono text-sm shadow-sm focus:border-accent focus:ring-2 focus:ring-accent/25 focus:outline-none"
            />
            {error && (
              <p className="mt-2 flex items-start gap-2 rounded-md bg-red-soft px-3 py-2 text-sm text-red">
                <Icon name="warning" size="sm" className="mt-0.5 shrink-0" />
                {error}
              </p>
            )}
            <Button
              className="mt-2"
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
        <div className="flex flex-col gap-2">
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
            <div className="rounded-lg border border-line p-3 text-sm">
              <p className="mb-2 font-medium">
                {t("ai.theAiAlsoSummarisedThe")}
              </p>
              <OfferLists offer={result.offer} />
              <Button
                size="sm"
                className="mt-2"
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
          className="self-start"
          icon="arrowLeft"
          onClick={onBack}
        >
          {t("ai.backToConversation")}
        </Button>
      )}
    </div>
  );
}
