import { Page } from "~/components/shell";
import { PageHeader } from "~/components/ui";
import { t } from "~/i18n";
import { startOf } from "~/lib/dates";
import { lastEvent, shownStatus } from "~/lib/insights";
import { useStore } from "~/lib/store";
import { openStatuses } from "~/lib/types";
import { eventInfo } from "~/lib/vocab";
import { type ApplicationRow, ApplicationsList } from "./applications-list";

export default function ApplicationsPage() {
  const store = useStore();
  const rows: ApplicationRow[] = store.applications
    .map((a) => {
      const event = lastEvent(a);
      const status = shownStatus(a, store.settings);
      return {
        id: a.id,
        company: a.company,
        position: a.position,
        location: a.location,
        kind: a.kind,
        channel: a.channel,
        status,
        open: openStatuses.includes(status),
        appliedOn: a.appliedOn,
        updatedAt: a.updatedAt,
        last: event
          ? {
              label: eventInfo[event.kind].label,
              date: event.date,
              note: event.note,
            }
          : null,
        next: a.next,
        search: [
          a.company,
          a.position,
          a.location,
          a.contact,
          a.channel,
          a.reference,
        ]
          .join(" ")
          .toLowerCase(),
      };
    })
    .sort((a, b) => {
      if ((a.status === "preparing") !== (b.status === "preparing"))
        return a.status === "preparing" ? -1 : 1;
      if (a.status === "preparing")
        return b.updatedAt.localeCompare(a.updatedAt);
      const da = a.appliedOn ? startOf(a.appliedOn) : "";
      const db = b.appliedOn ? startOf(b.appliedOn) : "";
      return db.localeCompare(da) || b.updatedAt.localeCompare(a.updatedAt);
    });
  const open = rows.filter((r) => r.open).length;

  return (
    <Page>
      <PageHeader
        title={t("Candidatures", "Applications")}
        description={
          rows.length > 0 &&
          t(
            `${rows.length} au total · ${open} ouverte${open > 1 ? "s" : ""}`,
            `${rows.length} in all · ${open} open`,
          )
        }
      />
      <ApplicationsList rows={rows} />
    </Page>
  );
}
