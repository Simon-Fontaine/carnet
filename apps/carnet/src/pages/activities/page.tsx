import { Page } from "~/components/shell";
import { PageHeader } from "~/components/ui";
import { t } from "~/i18n";
import { sortKey } from "~/lib/dates";
import { useStore } from "~/lib/store";
import { fileActivityId, isLibraryFile } from "~/lib/types";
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
    if (!f.sha && !isLibraryFile(f))
      waitingByLabel[f.label] = (waitingByLabel[f.label] ?? 0) + 1;
  return (
    <Page>
      <PageHeader
        title={t("nav.activities")}
        description={t("activities.everythingYouDoToFind")}
      />
      <ActivitiesView
        activities={activities}
        files={store.files.filter((f) => fileActivityId(f) !== null)}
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
