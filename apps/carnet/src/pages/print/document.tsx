/**
 * A CV or a letter alone, to print or save as PDF with the browser: A4 pages
 * without margins (the sheets have their own), titled with the file name.
 */
import { CvPaper, LetterPaper } from "@carnet/core/paper";
import { NotFound } from "~/components/not-found";
import { Pages } from "~/components/pages";
import { PrintFrame } from "~/components/print-frame";
import { t } from "~/i18n";
import { cvView, docProfile, letterView, pdfName } from "~/lib/docs";
import { usePhotoUrl } from "~/lib/photos";
import { useStore } from "~/lib/store";
import { useSearchParams } from "~/router";

export default function PrintDocument({ id }: { id: string }) {
  const store = useStore();
  const params = useSearchParams();
  const doc = store.documents.find((d) => d.id === id);
  const resolved = doc ? docProfile(doc, store) : null;
  usePhotoUrl(resolved?.photoSha ?? "");
  if (!doc || !resolved) return <NotFound />;
  const cv = doc.kind === "cv" ? cvView(doc, store) : null;
  const letter = doc.kind === "letter" ? letterView(doc, store) : null;
  const application =
    store.applications.find((a) => a.id === doc.applicationId) ?? null;
  const fileName = pdfName(doc, resolved.profile, application);
  const from = params.get("from");
  const back =
    from === "documents"
      ? "/documents"
      : from === "application" && application
        ? `/applications/${application.id}`
        : `/editor/${doc.id}`;

  return (
    <PrintFrame
      title={doc.title}
      fileName={fileName}
      back={back}
      backLabel={
        back === "/documents"
          ? t("nav.documents")
          : back.startsWith("/editor")
            ? t("print.editor")
            : t("common.application")
      }
      autoPrint={params.get("auto") === "1"}
    >
      <Pages version={JSON.stringify(cv ?? letter)}>
        {cv ? (
          <CvPaper view={cv} paged />
        ) : (
          letter && <LetterPaper view={letter} paged />
        )}
      </Pages>
    </PrintFrame>
  );
}
