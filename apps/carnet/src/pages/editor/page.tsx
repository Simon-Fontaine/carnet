/** /editor/:id — the editor, once the document is found. */
import { NotFound } from "~/components/not-found";
import { t } from "~/i18n";
import { useStore } from "~/lib/store";
import { Editor } from "./editor";

export default function EditorPage({ id }: { id: string }) {
  const store = useStore();
  const doc = store.documents.find((d) => d.id === id);
  if (!doc)
    return (
      <NotFound
        message={t("editor.thisDocumentNoLongerExists")}
      />
    );
  // A new key per document: the editor's history belongs to one document.
  return <Editor key={doc.id} initial={doc} />;
}
