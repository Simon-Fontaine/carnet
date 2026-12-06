/**
 * Copy/paste mode: the request goes to another AI chat, and its answer comes
 * back here.
 */
import { type ReactNode, useState } from "react";
import { Icon } from "~/components/icons";
import { copyText, toast } from "~/components/overlays";
import { Button, Textarea } from "~/components/ui";
import { t, uiLang } from "~/i18n";
import { saveOffer } from "~/lib/actions";
import { getStore, now } from "~/lib/store";
import type { OfferSummary } from "~/lib/types";
import { BatchCard, Prose, proposeBatch } from "./answer";
import type { BatchRecord } from "./chat";
import { contextBlock, contextParts } from "./context";
import { Starters } from "./frame";
import { OfferLists } from "./offer-card";
import type { AssistantProps } from "./panel";
import { pasteRequest, readOffer, readPasted, starters } from "./prompt";

export function PasteMode({
  props,
  onBack,
}: {
  props: AssistantProps;
  onBack: (() => void) | null;
}) {
  const [request, setRequest] = useState("");
  const [answer, setAnswer] = useState("");
  const [error, setError] = useState("");
  const [result, setResult] = useState<{
    message: string;
    batch: BatchRecord;
    offer: OfferSummary | null;
  } | null>(null);
  const [copied, setCopied] = useState(false);
  const { doc, application } = props;
  const choices = starters(doc, application, props.pagination);

  const copy = async () => {
    const profile = doc.frozen?.profile ?? getStore().profile;
    const { text: state } = contextBlock(
      contextParts(doc, profile, application, props.pagination),
      {},
    );
    const text = pasteRequest(
      doc.kind,
      uiLang(),
      state,
      request.trim() || choices[0]?.message || "",
      Boolean(application?.offerUrl && !application.offer),
    );
    if (
      await copyText(
        text,
        t("ai.requestCopied"),
      )
    )
      setCopied(true);
  };

  const read = () => {
    setError("");
    const parsed = readPasted(answer);
    if (!parsed.ok) return setError(parsed.error);
    const { proposals, errors } = proposeBatch(
      doc,
      props.proposals,
      parsed.value.edits,
      application,
      "paste",
    );
    const offer =
      application && !application.offer
        ? readOffer(parsed.value.offer, "url")
        : null;
    if (!proposals.length && !parsed.value.message && !offer)
      return setError(
        errors[0] ??
          t("ai.theAnswerProposesNoChange"),
      );
    if (proposals.length) props.onProposals([...props.proposals, ...proposals]);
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

  return (
    <div className="scrollbar-thin flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4 py-4">
      <p className="text-sm text-ink-2">
        {t("ai.withChatgptClaudeGeminiOr2")}
      </p>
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
              {copied
                ? t("ai.copied")
                : t("ai.copyRequest")}
            </Button>
          </>,
        )}
        {step(
          2,
          t("ai.pasteItIntoYourAi"),
        )}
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
              className="mt-2 w-full resize-y rounded-md border border-line bg-surface px-2.5 py-2 font-mono text-sm shadow-sm focus:border-accent focus:ring-2 focus:ring-accent-soft focus:outline-none"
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
              disabled={!answer.trim() || props.proposals.length > 0}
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
          <BatchCard batch={result.batch} props={props} />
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
                  toast(
                    t("ai.offerSummarySaved"),
                  );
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
