/**
 * The assistant, beside a document: a conversation about it. It proposes
 * changes, shown on the page and accepted or refused one by one; it never
 * changes anything by itself. Without a connection, the same proposals come
 * from any AI chat through copy and paste.
 */
import type { Pagination } from "~/lib/paginate";
import type { Application, Doc } from "~/lib/types";
import type { Decision } from "./chat";
import { Chat } from "./chat-view";
import type { Proposal } from "./edits";
import { AssistantFrame } from "./frame";
import { PasteMode } from "./paste-mode";

export interface AssistantProps {
  doc: Doc;
  application: Application | null;
  /** The pages the document takes, as shown. */
  pagination: Pagination;
  /** Changes waiting for the person's decision (shown on the page). */
  proposals: Proposal[];
  /** What became of the proposals already decided. */
  decisions: Record<string, Decision>;
  onProposals: (proposals: Proposal[]) => void;
  onAccept: (id: string) => void;
  onReject: (id: string) => void;
  onAcceptAll: () => void;
  onRejectAll: () => void;
  onClose: () => void;
}

export default function Assistant(props: AssistantProps) {
  return (
    <AssistantFrame
      onClose={props.onClose}
      chat={(target, head) => (
        <Chat
          key={`${target.provider}:${target.model}`}
          props={props}
          target={target}
          head={head}
        />
      )}
      paste={(onBack) => <PasteMode props={props} onBack={onBack} />}
    />
  );
}
