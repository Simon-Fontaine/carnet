import { cn } from "@carnet/core/cn";
import { useMemo } from "react";
import { Icon } from "~/components/icons";
import { openNewApplication } from "~/components/new-application";
import { Badge, Button, Empty, FilterChip, Segmented } from "~/components/ui";
import { t, tPlural } from "~/i18n";
import { compact, describe, relative } from "~/lib/dates";
import {
  type ApplicationKind,
  type NextStep,
  type ShownStatus,
  shownStatuses,
} from "~/lib/types";
import { kindInfo, statusInfo } from "~/lib/vocab";
import { Link, navigate, useSearchParams } from "~/router";

export interface ApplicationRow {
  id: string;
  company: string;
  position: string;
  location: string;
  kind: ApplicationKind;
  channel: string;
  status: ShownStatus;
  open: boolean;
  appliedOn: string;
  updatedAt: string;
  last: { label: string; date: string; note: string } | null;
  next: NextStep | null;
  search: string;
}

type Filter = "open" | "closed" | "all";

/** Shared by the header and the rows, so the columns line up (tablets up). */
const columns =
  "grid grid-cols-[minmax(0,2.2fr)_8.5rem_minmax(0,1.5fr)_minmax(0,1.3fr)] gap-4";

function readTab(raw: string | null): Filter {
  return raw === "closed" || raw === "all" ? raw : "open";
}

function readStatus(raw: string | null): ShownStatus | "" {
  return raw && shownStatuses.includes(raw as ShownStatus)
    ? (raw as ShownStatus)
    : "";
}

export function ApplicationsList({ rows }: { rows: ApplicationRow[] }) {
  const params = useSearchParams();
  const filter = readTab(params.get("tab"));
  const statusFilter = readStatus(params.get("status"));
  const query = params.get("q") ?? "";

  const setParams = (patch: {
    tab?: Filter;
    status?: ShownStatus | "";
    q?: string;
  }) => {
    const nextTab = patch.tab ?? filter;
    const nextStatus = patch.status !== undefined ? patch.status : statusFilter;
    const nextQ = patch.q !== undefined ? patch.q : query;
    const next = new URLSearchParams();
    if (nextTab !== "open") next.set("tab", nextTab);
    if (nextStatus) next.set("status", nextStatus);
    if (nextQ) next.set("q", nextQ);
    const qs = next.toString();
    navigate(qs ? `/applications?${qs}` : "/applications", {
      replace: true,
      scroll: false,
    });
  };
  const setFilter = (next: Filter) => setParams({ tab: next, status: "" });
  const setStatusFilter = (next: ShownStatus | "") =>
    setParams({ status: next });
  const setQuery = (next: string) => setParams({ q: next });
  const counts = {
    open: rows.filter((r) => r.open).length,
    closed: rows.filter((r) => !r.open).length,
    all: rows.length,
  };
  const inTab = useMemo(
    () =>
      rows.filter((r) => filter === "all" || (filter === "open") === r.open),
    [rows, filter],
  );
  const availableStatuses = useMemo(
    () => shownStatuses.filter((s) => inTab.some((r) => r.status === s)),
    [inTab],
  );
  const activeStatus =
    statusFilter && availableStatuses.includes(statusFilter)
      ? statusFilter
      : "";
  const q = query.trim().toLowerCase();
  const visible = useMemo(
    () =>
      inTab.filter(
        (r) =>
          (!activeStatus || r.status === activeStatus) &&
          (!q || r.search.includes(q)),
      ),
    [inTab, activeStatus, q],
  );
  const allMatches = useMemo(
    () => (q ? rows.filter((r) => r.search.includes(q)).length : 0),
    [rows, q],
  );

  if (rows.length === 0)
    return (
      <Empty
        icon="applications"
        title={t("applications.noApplicationsYet")}
        action={
          <Button variant="primary" icon="plus" onClick={openNewApplication}>
            {t("common.newApplication")}
          </Button>
        }
      >
        {t("applications.spotAnOpeningCreateThe")}
      </Empty>
    );

  return (
    <>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <Segmented
          label={t("applications.applicationFilter")}
          value={filter}
          onChange={setFilter}
          options={[
            {
              value: "open",
              label: (
                <>
                  {t("applications.open")} <Count n={counts.open} />
                </>
              ),
            },
            {
              value: "closed",
              label: (
                <>
                  {t("applications.closed")} <Count n={counts.closed} />
                </>
              ),
            },
            {
              value: "all",
              label: (
                <>
                  {t("applications.all")} <Count n={counts.all} />
                </>
              ),
            },
          ]}
        />
        <label className="relative w-full sm:w-64">
          <span className="sr-only">{t("applications.search")}</span>
          <Icon
            name="search"
            size="sm"
            className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-ink-3"
          />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t("applications.search")}
            className="h-8 w-full rounded-md border border-line bg-surface pr-2.5 pl-8 text-base shadow-sm transition-colors hover:border-line-strong focus:border-accent focus:ring-2 focus:ring-accent/25 focus:outline-none"
          />
        </label>
      </div>

      {availableStatuses.length > 1 && (
        <div className="mb-4 flex flex-nowrap gap-1.5 overflow-x-auto pb-1 sm:flex-wrap sm:overflow-visible sm:pb-0">
          {availableStatuses.map((status) => {
            const selected = activeStatus === status;
            return (
              <FilterChip
                key={status}
                pressed={selected}
                onClick={() => setStatusFilter(selected ? "" : status)}
                tone={statusInfo[status].tone}
                count={inTab.filter((r) => r.status === status).length}
              >
                {statusInfo[status].label}
              </FilterChip>
            );
          })}
        </div>
      )}

      {visible.length === 0 ? (
        <Empty
          icon="search"
          title={
            query
              ? t("applications.nothingFor", { query })
              : t("applications.noApplicationsHere")
          }
          action={
            query || activeStatus ? (
              <div className="flex flex-wrap justify-center gap-2">
                {q && filter !== "all" && allMatches > 0 && (
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={() => setParams({ tab: "all", status: "" })}
                  >
                    {tPlural("applications.showMatchesInAll", allMatches)}
                  </Button>
                )}
                <Button
                  size="sm"
                  onClick={() => setParams({ q: "", status: "" })}
                >
                  {t("applications.clearFilters")}
                </Button>
              </div>
            ) : undefined
          }
        >
          {query
            ? t("applications.searchByCompanyPositionPlace")
            : filter === "open"
              ? t("applications.allYourApplicationsAreClosed")
              : t("applications.noClosedApplicationsYet")}
        </Empty>
      ) : (
        <div className="overflow-hidden rounded-lg border border-line bg-surface shadow-sm">
          <div
            aria-hidden
            className={cn(
              columns,
              "hidden border-b border-line bg-sunken/60 px-4 py-2 text-xs font-medium text-ink-3 md:grid",
            )}
          >
            <span>{t("applications.companyAndPosition")}</span>
            <span>{t("report.doc.col.status")}</span>
            <span>{t("applications.latestNews")}</span>
            <span>{t("application.nextStep")}</span>
          </div>
          <ul className="divide-y divide-line">
            {visible.map((row) => (
              <li key={row.id}>
                <Link
                  href={`/applications/${row.id}`}
                  className="block px-4 py-3 transition-colors hover:bg-bg md:grid md:grid-cols-[minmax(0,2.2fr)_8.5rem_minmax(0,1.5fr)_minmax(0,1.3fr)] md:items-center md:gap-4"
                >
                  <div className="flex min-w-0 items-start justify-between gap-3 md:block">
                    <div className="min-w-0">
                      <div className="line-clamp-2 font-medium lg:line-clamp-1">
                        {row.company}
                      </div>
                      <div className="line-clamp-2 text-sm text-ink-2 lg:line-clamp-1">
                        {row.position || kindInfo[row.kind].label}
                        {row.location && (
                          <span className="text-ink-3"> · {row.location}</span>
                        )}
                      </div>
                    </div>
                    <span className="shrink-0 md:hidden">
                      <Badge tone={statusInfo[row.status].tone}>
                        {statusInfo[row.status].label}
                      </Badge>
                    </span>
                  </div>
                  <div className="hidden flex-col items-start gap-0.5 md:flex">
                    <Badge tone={statusInfo[row.status].tone}>
                      {statusInfo[row.status].label}
                    </Badge>
                    <span className="text-xs text-ink-3 tabular-nums">
                      {row.appliedOn
                        ? t("applications.sentOn", {
                            appliedOn: compact(row.appliedOn),
                          })
                        : ""}
                    </span>
                  </div>
                  <div className="hidden min-w-0 text-sm md:block">
                    {row.last ? (
                      <>
                        <div className="truncate">
                          {row.last.note || row.last.label}
                        </div>
                        <div className="truncate text-ink-3">
                          {row.last.note ? `${row.last.label} · ` : ""}
                          {relative(row.last.date)}
                        </div>
                      </>
                    ) : (
                      <span className="text-ink-3">
                        {row.appliedOn ? t("applications.none") : "—"}
                      </span>
                    )}
                  </div>
                  <div
                    className={cn(
                      "hidden min-w-0 text-sm md:block",
                      !row.next && "text-ink-3",
                    )}
                  >
                    {row.next ? (
                      <>
                        <div className="truncate">
                          {row.next.note || t("common.todo")}
                        </div>
                        <div className="truncate text-ink-3">
                          {describe(row.next.date, false)}
                        </div>
                      </>
                    ) : (
                      "—"
                    )}
                  </div>
                  <div className="mt-1 line-clamp-2 text-sm text-ink-3 md:hidden">
                    {[
                      row.appliedOn &&
                        t("applications.sentOn2", {
                          appliedOn: compact(row.appliedOn),
                        }),
                      row.next &&
                        t("applications.nextStep", {
                          note: row.next.note || t("common.todo"),
                          when: describe(row.next.date, false),
                        }),
                      !row.next &&
                        row.last &&
                        `${row.last.label}, ${relative(row.last.date)}`,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  );
}

function Count({ n }: { n: number }) {
  return <span className="ml-1 text-ink-3 tabular-nums">{n}</span>;
}
