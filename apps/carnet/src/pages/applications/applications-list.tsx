import { cn } from "@carnet/core/cn";
import { useMemo, useState } from "react";
import { Icon } from "~/components/icons";
import { openNewApplication } from "~/components/new-application";
import { Badge, Button, Empty, FilterChip, Segmented } from "~/components/ui";
import { t } from "~/i18n";
import { compact, describe, relative } from "~/lib/dates";
import {
  type ApplicationKind,
  type NextStep,
  type ShownStatus,
  shownStatuses,
} from "~/lib/types";
import { kindInfo, statusInfo } from "~/lib/vocab";
import { Link } from "~/router";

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

export function ApplicationsList({ rows }: { rows: ApplicationRow[] }) {
  const [filter, setFilter] = useState<Filter>("open");
  const [statusFilter, setStatusFilter] = useState<ShownStatus | "">("");
  const [query, setQuery] = useState("");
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
        title={t("Aucune candidature pour l'instant", "No applications yet")}
        action={
          <Button variant="primary" icon="plus" onClick={openNewApplication}>
            {t("Nouvelle candidature", "New application")}
          </Button>
        }
      >
        {t(
          "Repérez une offre, créez la candidature, préparez le CV et la lettre : tout reste ici, avec les PDF envoyés.",
          "Spot an opening, create the application, prepare the CV and letter: everything stays here, with the PDFs you sent.",
        )}
      </Empty>
    );

  return (
    <>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <Segmented
          label={t("Filtre des candidatures", "Application filter")}
          value={filter}
          onChange={(next) => {
            setFilter(next);
            setStatusFilter("");
          }}
          options={[
            {
              value: "open",
              label: (
                <>
                  {t("Ouvertes", "Open")} <Count n={counts.open} />
                </>
              ),
            },
            {
              value: "closed",
              label: (
                <>
                  {t("Clôturées", "Closed")} <Count n={counts.closed} />
                </>
              ),
            },
            {
              value: "all",
              label: (
                <>
                  {t("Toutes", "All")} <Count n={counts.all} />
                </>
              ),
            },
          ]}
        />
        <label className="relative w-full sm:w-64">
          <span className="sr-only">{t("Rechercher", "Search")}</span>
          <Icon
            name="search"
            size="sm"
            className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-ink-3"
          />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t("Rechercher", "Search")}
            className="h-9 w-full rounded-md border border-line bg-surface pr-2.5 pl-8 shadow-sm transition-colors hover:border-line-strong focus:border-accent focus:ring-2 focus:ring-accent-soft focus:outline-none sm:h-8"
          />
        </label>
      </div>

      {availableStatuses.length > 1 && (
        <div className="mb-4 flex flex-wrap gap-1.5">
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
              ? t(`Rien pour « ${query} »`, `Nothing for "${query}"`)
              : t("Aucune candidature ici", "No applications here")
          }
          action={
            query || activeStatus ? (
              <div className="flex flex-wrap justify-center gap-2">
                {q && filter !== "all" && allMatches > 0 && (
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={() => {
                      setFilter("all");
                      setStatusFilter("");
                    }}
                  >
                    {t(
                      `Voir ${allMatches} résultat${allMatches > 1 ? "s" : ""} dans Toutes`,
                      `Show ${allMatches} match${allMatches === 1 ? "" : "es"} in All`,
                    )}
                  </Button>
                )}
                <Button
                  size="sm"
                  onClick={() => {
                    setQuery("");
                    setStatusFilter("");
                  }}
                >
                  {t("Réinitialiser les filtres", "Clear filters")}
                </Button>
              </div>
            ) : undefined
          }
        >
          {query
            ? t(
                "Cherchez par entreprise, poste, lieu, contact ou référence.",
                "Search by company, position, place, contact or reference.",
              )
            : filter === "open"
              ? t(
                  "Toutes vos candidatures sont clôturées.",
                  "All your applications are closed.",
                )
              : t(
                  "Aucune candidature clôturée pour l'instant.",
                  "No closed applications yet.",
                )}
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
            <span>{t("Entreprise et poste", "Company and position")}</span>
            <span>{t("Statut", "Status")}</span>
            <span>{t("Dernière nouvelle", "Latest news")}</span>
            <span>{t("Prochaine étape", "Next step")}</span>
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
                        ? t(
                            `envoyée le ${compact(row.appliedOn)}`,
                            `sent on ${compact(row.appliedOn)}`,
                          )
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
                        {row.appliedOn ? t("Aucune", "None") : "—"}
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
                          {row.next.note || t("À faire", "To do")}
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
                        t(
                          `Envoyée le ${compact(row.appliedOn)}`,
                          `Sent on ${compact(row.appliedOn)}`,
                        ),
                      row.next &&
                        t(
                          `${row.next.note || "À faire"} : ${describe(row.next.date, false)}`,
                          `${row.next.note || "To do"}: ${describe(row.next.date, false)}`,
                        ),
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
