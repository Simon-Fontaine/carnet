import { useEffect } from "react";
import { NotFound } from "~/components/not-found";
import { DocThumb } from "~/components/thumb";
import { t } from "~/i18n";
import { getStoreIndexes } from "~/lib/indexes";
import { daysWithoutAnswer, shownStatus } from "~/lib/insights";
import { useStore } from "~/lib/store";
import { fileDocumentId, isLibraryFile } from "~/lib/types";
import {
  ApplicationView,
  type Attachment,
  type DocCard,
} from "./application-view";

export default function ApplicationPage({ id }: { id: string }) {
  const store = useStore();
  const indexes = getStoreIndexes(store);
  const application = indexes.applicationsById.get(id);

  useEffect(() => {
    document.title = application
      ? `${application.company} · Carnet`
      : `${t("common.application")} · Carnet`;
  }, [application]);

  if (!application)
    return <NotFound message={t("application.thisApplicationDoesntExistOr")} />;

  const files = [...(indexes.filesByApplication.get(id) ?? [])];
  const docs: DocCard[] = [...(indexes.documentsByApplication.get(id) ?? [])]
    .sort((a, b) =>
      a.kind === b.kind
        ? a.createdAt.localeCompare(b.createdAt)
        : a.kind === "cv"
          ? -1
          : 1,
    )
    .map((d) => ({
      id: d.id,
      kind: d.kind,
      title: d.title,
      lang: d.lang,
      sentAt: d.sentAt,
      updatedAt: d.updatedAt,
      thumb: <DocThumb doc={d} store={store} width={72} />,
      pdf:
        files.find((f) => fileDocumentId(f) === d.id && Boolean(f.sha)) ?? null,
      waitingPdf:
        files.find((f) => fileDocumentId(f) === d.id && !f.sha) ?? null,
    }));

  const waitingByLabel: Record<string, number> = {};
  for (const f of store.files)
    if (!f.sha && !isLibraryFile(f))
      waitingByLabel[f.label] = (waitingByLabel[f.label] ?? 0) + 1;

  // Reusable library attachments (same list managed in Documents).
  const library = new Map<string, Attachment>();
  for (const f of indexes.libraryFiles)
    if (f.sha)
      library.set(f.sha, {
        label: f.label,
        sha: f.sha,
        name: f.name,
        size: f.size,
        mime: f.mime,
      });

  const cvTemplates = store.documents
    .filter((d) => d.kind === "cv" && d.applicationId !== id)
    .sort(
      (a, b) =>
        Number(Boolean(a.applicationId)) - Number(Boolean(b.applicationId)) ||
        b.updatedAt.localeCompare(a.updatedAt),
    )
    .map((d) => ({ id: d.id, title: d.title, lang: d.lang }));
  const letters = store.documents
    .filter((d) => d.kind === "letter" && d.applicationId !== id)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .map((d) => ({ id: d.id, title: d.title, lang: d.lang }));

  return (
    <ApplicationView
      application={application}
      shown={{
        status: shownStatus(application, store.settings),
        days: daysWithoutAnswer(application),
        limit: store.settings.noResponseDays,
      }}
      docs={docs}
      files={files}
      waitingByLabel={waitingByLabel}
      library={[...library.values()]}
      cvTemplates={cvTemplates}
      letters={letters}
    />
  );
}
