/**
 * The assistant beside every page: it reads the job search (overview.ts) to
 * answer about it, says what to do next and drafts the messages to send. It
 * changes nothing in Carnet; a drafted message is copied, or opened in the
 * e-mail app, with the person's name put in here, never sent.
 */
import { useEffect, useState } from "react";
import { Icon } from "~/components/icons";
import { copyText } from "~/components/overlays";
import { Button, buttonClass, IconButton, Textarea } from "~/components/ui";
import { t, uiLang } from "~/i18n";
import { takeAsk, useAssistant } from "~/lib/assistant";
import { OVERVIEW } from "~/lib/db";
import { getStore, useStore } from "~/lib/store";
import type { Handled, Target } from "./chat";
import { useConnection } from "./connection";
import { contextBlock } from "./context";
import {
  AssistantFrame,
  Composer,
  type Head,
  Loading,
  Notice,
  Starters,
  Thread,
  useChat,
} from "./frame";
import type { ToolCall } from "./llm";
import { overviewParts } from "./overview";
import {
  draftMessage,
  type MessageDraft,
  overviewPasteRequest,
  overviewPrompt,
  overviewStarters,
  readMessage,
} from "./prompt";

/** The first e-mail address in a free text (an application's contact). */
const emailIn = (text: string) =>
  text.match(/[\w.+-]+@[\w-]+(\.[\w-]+)+/)?.[0] ?? "";

function DraftCard({ draft }: { draft: MessageDraft }) {
  const store = useStore();
  const application = store.applications.find(
    (a) => a.id === draft.application,
  );
  const body = draft.body
    .replace(/\{\{\s*name\s*\}\}/gi, store.profile.name)
    .trim();
  const to = application ? emailIn(application.contact) : "";
  const mailto = `mailto:${to}?subject=${encodeURIComponent(draft.subject)}&body=${encodeURIComponent(body)}`;
  return (
    <div className="rounded-lg border border-line bg-surface shadow-sm">
      <p className="flex items-center gap-1.5 border-b border-line px-3 py-2 text-sm font-medium">
        <Icon name="send" size="sm" className="shrink-0 text-accent" />
        <span className="truncate">
          {application
            ? [application.company, application.position]
                .filter(Boolean)
                .join(" · ")
            : t("Message à envoyer", "Message to send")}
        </span>
      </p>
      {draft.subject && (
        <div className="flex items-center gap-2 border-b border-line py-1 pr-1 pl-3 text-sm">
          <p className="min-w-0 flex-1">
            <span className="text-ink-3">{t("Objet : ", "Subject: ")}</span>
            {draft.subject}
          </p>
          <IconButton
            icon="copy"
            size="sm"
            label={t("Copier l'objet", "Copy the subject")}
            onClick={() =>
              void copyText(draft.subject, t("Objet copié", "Subject copied"))
            }
          />
        </div>
      )}
      <p className="px-3 py-2.5 text-sm leading-relaxed whitespace-pre-line">
        {body}
      </p>
      <div className="flex flex-wrap gap-2 border-t border-line px-3 py-2">
        <Button
          size="sm"
          variant="primary"
          icon="copy"
          onClick={() =>
            void copyText(body, t("Message copié", "Message copied"))
          }
        >
          {t("Copier le message", "Copy the message")}
        </Button>
        {draft.subject && (
          <a href={mailto} className={buttonClass("ghost", "sm")}>
            <Icon name="send" size="sm" />
            {t("Ouvrir dans la messagerie", "Open in your e-mail app")}
          </a>
        )}
      </div>
    </div>
  );
}

function OverviewChat({ target, head }: { target: Target; head: Head }) {
  const connection = useConnection();
  const store = useStore();
  const { ask } = useAssistant();
  const chat = useChat(OVERVIEW, () => overviewPrompt(uiLang()), target);
  const { conversation } = chat;
  const noticed = connection.prefs.noticeSeen;

  const handle = (call: ToolCall): Handled => {
    const draft = call.name === "draft_message" && readMessage(call.input);
    return draft
      ? {
          result: {
            callId: call.id,
            name: call.name,
            content:
              "Shown to the person in a card, to copy or open in their e-mail app.",
          },
          retry: false,
        }
      : {
          result: {
            callId: call.id,
            name: call.name,
            isError: true,
            content:
              call.name === "draft_message"
                ? 'Nothing shown: expected {"application": "", "subject": "", "body": "…"} with a body.'
                : `Unknown tool ${call.name}.`,
          },
          retry: true,
        };
  };

  const send = (message: string) => {
    const text = message.trim();
    if (!conversation || !noticed || !text) return false;
    let drafted = 0;
    return chat.send({
      text,
      conversation,
      parts: overviewParts(getStore(), uiLang()),
      tools: [draftMessage],
      handle: (call) => {
        const handled = handle(call);
        if (!handled.result.isError) drafted++;
        return handled;
      },
      done: () =>
        drafted
          ? t(
              "Message rédigé, prêt à copier.",
              "Message drafted, ready to copy.",
            )
          : t("L'assistant a répondu.", "The assistant answered."),
    });
  };

  // A request handed over by a page goes as soon as the assistant can send it.
  const ready = Boolean(conversation) && noticed && !chat.busy;
  // biome-ignore lint/correctness/useExhaustiveDependencies: sends a handed-over request once, when it can
  useEffect(() => {
    if (!ask || !ready) return;
    const text = takeAsk();
    if (text) send(text);
  }, [ask, ready]);

  const header = head(chat.menu);
  if (!conversation)
    return (
      <>
        {header}
        <Loading />
      </>
    );

  return (
    <>
      {header}
      <Thread
        conversation={conversation}
        draft={chat.draft}
        status={chat.status}
        labels={{
          proposing: () => t("Rédaction du message…", "Writing the message…"),
        }}
        call={(call) => {
          const draft =
            call.name === "draft_message" && readMessage(call.input);
          return draft ? <DraftCard draft={draft} /> : null;
        }}
        before={
          <>
            {!noticed && <Notice target={target} />}
            {!conversation.items.length && noticed && (
              <div className="flex flex-col gap-2">
                <p className="text-ink-2">
                  {t(
                    "Demandez où vous en êtes, quoi faire ensuite, ou un message à envoyer. L'assistant lit vos candidatures, sans rien modifier.",
                    "Ask where you stand, what to do next, or for a message to send. The assistant reads your applications and changes nothing.",
                  )}
                </p>
                <Starters list={overviewStarters(store)} onPick={send} />
              </div>
            )}
          </>
        }
      />
      <Composer
        target={target}
        send={send}
        busy={chat.busy}
        stop={chat.stop}
        disabled={!noticed}
        placeholder={t(
          "Posez une question, demandez un e-mail…",
          "Ask a question, ask for an e-mail…",
        )}
      />
    </>
  );
}

/** Without a connection: the same request, for another AI chat. */
function OverviewPaste({ onBack }: { onBack: (() => void) | null }) {
  const store = useStore();
  const choices = overviewStarters(store);
  const [request, setRequest] = useState(() => takeAsk() ?? "");
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    const lang = uiLang();
    const { text: state } = contextBlock(overviewParts(getStore(), lang), {});
    const text = overviewPasteRequest(
      lang,
      state,
      request.trim() || choices[0].message,
    );
    if (
      await copyText(
        text,
        t(
          "Demande copiée : collez-la dans votre IA",
          "Request copied: paste it into your AI",
        ),
      )
    )
      setCopied(true);
  };

  return (
    <div className="scrollbar-thin flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-4">
      <p className="text-sm text-ink-2">
        {t(
          "Avec ChatGPT, Claude, Gemini ou une autre IA, sans clé : copiez la demande, collez-la dans l'IA et lisez sa réponse là-bas. La demande contient vos candidatures et votre profil, sans votre nom ni vos coordonnées.",
          "With ChatGPT, Claude, Gemini or another AI, without a key: copy the request, paste it into the AI and read its answer there. The request holds your applications and profile, without your name or contact details.",
        )}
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
        aria-label={t("Votre demande", "Your request")}
        placeholder={choices[0].message}
        className="w-full"
      />
      <Button
        className="self-start"
        icon={copied ? "check" : "copy"}
        onClick={copy}
      >
        {copied
          ? t("Copiée", "Copied")
          : t("Copier la demande", "Copy the request")}
      </Button>
      {onBack && (
        <Button
          variant="ghost"
          className="self-start"
          icon="arrowLeft"
          onClick={onBack}
        >
          {t("Revenir à la conversation", "Back to the conversation")}
        </Button>
      )}
    </div>
  );
}

export default function AssistantDrawer({ onClose }: { onClose: () => void }) {
  return (
    <AssistantFrame
      onClose={onClose}
      chat={(target, head) => (
        <OverviewChat
          key={`${target.provider}:${target.model}`}
          target={target}
          head={head}
        />
      )}
      paste={(onBack) => <OverviewPaste onBack={onBack} />}
    />
  );
}
