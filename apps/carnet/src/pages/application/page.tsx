import { useEffect } from "react";
import { NotFound } from "~/components/not-found";
import { DocThumb } from "~/components/thumb";
import { t } from "~/i18n";
import { daysWithoutAnswer, shownStatus } from "~/lib/insights";
import { useStore } from "~/lib/store";
import {
  ApplicationView,
  type Attachment,
  type DocCard,
} from "./application-view";

export default function ApplicationPage({ id }: { id: string }) {
  const store = useStore();
  const application = store.applications.find((a) => a.id === id);

  useEffect(() => {
    document.title = application
      ? `${application.company} · Carnet`
      : `${t("Candidature", "Application")} · Carnet`;
  }, [application]);

  if (!application)
    return (
      <NotFound
        message={t(
          "Cette candidature n'existe pas, ou plus.",
          "This application doesn't exist, or no longer.",
        )}
      />
    );

  const docs: DocCard[] = store.documents
    .filter((d) => d.applicationId === id)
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
        store.files.find(
          (f) => f.documentId === d.id && f.applicationId === id && f.sha,
        ) ?? null,
      waitingPdf:
        store.files.find(
          (f) => f.documentId === d.id && f.applicationId === id && !f.sha,
        ) ?? null,
    }));

  const files = store.files.filter((f) => f.applicationId === id);
  const waitingByLabel: Record<string, number> = {};
  for (const f of store.files)
    if (!f.sha && f.role !== "library")
      waitingByLabel[f.label] = (waitingByLabel[f.label] ?? 0) + 1;

  // Attachments already used elsewhere (a diploma, a reference letter…), once each.
  const library = new Map<string, Attachment>();
  for (const f of store.files)
    if (f.sha && !f.documentId && (f.role === "library" || f.role === "sent"))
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
