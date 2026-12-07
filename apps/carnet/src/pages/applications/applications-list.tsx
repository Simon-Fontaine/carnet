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
import styles from "./applications-list.module.css";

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
      <div className={styles.toolbar}>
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
        <label className={styles.searchWrap}>
          <span className="sr-only">{t("applications.search")}</span>
          <Icon name="search" size="sm" className={styles.searchIcon} />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t("applications.search")}
            className={styles.searchInput}
          />
        </label>
      </div>

      {availableStatuses.length > 1 && (
        <div className={styles.chips}>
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
              ? t("common.nothingFor", { query })
              : t("applications.noApplicationsHere")
          }
          action={
            query || activeStatus ? (
              <div className={styles.emptyActions}>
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
        <div className={styles.card}>
          <div aria-hidden className={styles.tableHeader}>
            <span>{t("applications.companyAndPosition")}</span>
            <span>{t("report.doc.col.status")}</span>
            <span>{t("applications.latestNews")}</span>
            <span>{t("application.nextStep")}</span>
          </div>
          <ul className={styles.list}>
            {visible.map((row) => (
              <li key={row.id}>
                <Link
                  href={`/applications/${row.id}`}
                  className={styles.rowLink}
                >
                  <div className={styles.companyCol}>
                    <div className={styles.companyText}>
                      <div className={styles.company}>{row.company}</div>
                      <div className={styles.position}>
                        {row.position || kindInfo[row.kind].label}
                        {row.location && (
                          <span className={styles.faint}>
                            {" "}
                            · {row.location}
                          </span>
                        )}
                      </div>
                    </div>
                    <span className={styles.mobileBadge}>
                      <Badge tone={statusInfo[row.status].tone}>
                        {statusInfo[row.status].label}
                      </Badge>
                    </span>
                  </div>
                  <div className={styles.statusCol}>
                    <Badge tone={statusInfo[row.status].tone}>
                      {statusInfo[row.status].label}
                    </Badge>
                    <span className={styles.sentDate}>
                      {row.appliedOn
                        ? t("applications.sentOn", {
                            appliedOn: compact(row.appliedOn),
                          })
                        : ""}
                    </span>
                  </div>
                  <div className={styles.detailCol}>
                    {row.last ? (
                      <>
                        <div className={styles.truncate}>
                          {row.last.note || row.last.label}
                        </div>
                        <div className={styles.truncateFaint}>
                          {row.last.note ? `${row.last.label} · ` : ""}
                          {relative(row.last.date)}
                        </div>
                      </>
                    ) : (
                      <span className={styles.faint}>
                        {row.appliedOn ? t("applications.none") : "—"}
                      </span>
                    )}
                  </div>
                  <div
                    className={cn(styles.detailCol, !row.next && styles.faint)}
                  >
                    {row.next ? (
                      <>
                        <div className={styles.truncate}>
                          {row.next.note || t("common.todo")}
                        </div>
                        <div className={styles.truncateFaint}>
                          {describe(row.next.date, false)}
                        </div>
                      </>
                    ) : (
                      "—"
                    )}
                  </div>
                  <div className={styles.mobileMeta}>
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
  return <span className={styles.count}>{n}</span>;
}
