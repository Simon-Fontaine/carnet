import { Page } from "~/components/shell";
import { PageHeader } from "~/components/ui";
import { t } from "~/i18n";
import { sortKey } from "~/lib/dates";
import { useStore } from "~/lib/store";
import { ActivitiesView } from "./activities-view";

export default function ActivitiesPage() {
  const store = useStore();
  const activities = [...store.activities].sort(
    (a, b) =>
      sortKey(b.date).localeCompare(sortKey(a.date)) ||
      b.time.localeCompare(a.time),
  );
  const waitingByLabel: Record<string, number> = {};
  for (const f of store.files)
    if (!f.sha && f.role !== "library")
      waitingByLabel[f.label] = (waitingByLabel[f.label] ?? 0) + 1;
  return (
    <Page>
      <PageHeader
        title={t("Démarches", "Activities")}
        description={t(
          "Tout ce que vous faites pour trouver un emploi, en plus des candidatures.",
          "Everything you do to find a job, besides applications.",
        )}
      />
      <ActivitiesView
        activities={activities}
        files={store.files.filter((f) => f.activityId)}
        waitingByLabel={waitingByLabel}
        organisations={[
          ...new Set(
            store.activities.map((a) => a.organisation).filter(Boolean),
          ),
        ].sort()}
      />
    </Page>
  );
}
