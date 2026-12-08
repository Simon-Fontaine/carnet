/** The job-search report: printed landscape by the browser, previewed on screen. */
import { cn } from "@carnet/core/cn";
import { short } from "~/lib/dates";
import { type Report, reportText } from "~/lib/report";
import styles from "./report.module.css";

export function ReportDocument({ report }: { report: Report }) {
  const text = reportText(report.lang);
  const c = text.columns;
  return (
    <div lang={report.lang} className={cn("report", styles.root)}>
      <h1 className={styles.title}>{text.title}</h1>
      <div className={styles.name}>{report.name}</div>
      {report.lines.map((line) => (
        <div key={line} className={styles.soft}>
          {line}
        </div>
      ))}
      <div className={styles.soft}>
        {text.period(
          short(report.from),
          short(report.to),
          short(report.madeOn),
        )}
      </div>

      <ul className={styles.summary}>
        {report.summary.map((line) => (
          <li key={line} className={styles.summaryItem}>
            <span aria-hidden>•</span>
            {line}
          </li>
        ))}
      </ul>

      <h2 className={styles.sectionTitle}>{text.applications}</h2>
      {report.rows.length === 0 ? (
        <p className={styles.soft}>{text.none}</p>
      ) : (
        <table className={cn(styles.table, styles.tableApplications)}>
          <thead>
            <tr>
              <th className={styles.colNum}>{c.n}</th>
              <th className={styles.colDate}>{c.date}</th>
              <th className={styles.colCompany}>{c.company}</th>
              <th className={styles.colPosition}>{c.position}</th>
              <th className={styles.colHow}>{c.how}</th>
              <th className={styles.colStatus}>{c.status}</th>
              <th>{c.follow}</th>
            </tr>
          </thead>
          <tbody>
            {report.rows.map((row) => (
              <tr key={row.n}>
                <td className={styles.tabular}>{row.n}</td>
                <td className={styles.date}>{row.date}</td>
                <td>
                  <div className={styles.company}>{row.company}</div>
                  {row.location && <div>{row.location}</div>}
                  {row.contact && (
                    <div className={styles.soft}>{row.contact}</div>
                  )}
                </td>
                <td>
                  <div>{row.position}</div>
                  {row.reference && (
                    <div className={styles.soft}>
                      {text.ref} {row.reference}
                    </div>
                  )}
                </td>
                <td>
                  <div>{row.kind}</div>
                  {row.channel && <div>{row.channel}</div>}
                  {row.sent && <div className={styles.soft}>{row.sent}</div>}
                </td>
                <td>{row.status}</td>
                <td>
                  {row.events.length === 0 ? (
                    <span className={styles.faint}>{text.noAnswer}</span>
                  ) : (
                    row.events.map((e) => (
                      <div key={`${e.date}-${e.text}`}>
                        <span className={styles.date}>{e.date}</span>
                        {text.colon}
                        {e.text}
                      </div>
                    ))
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      <h2 className={styles.sectionTitleActivities}>{text.activities}</h2>
      {report.activities.length === 0 ? (
        <p className={styles.soft}>{text.noActivity}</p>
      ) : (
        <table className={styles.table}>
          <thead>
            <tr>
              <th className={styles.colDate}>{c.date}</th>
              <th className={styles.colCompany}>{c.organisation}</th>
              <th className={styles.colActivity}>{c.activity}</th>
              <th>{c.detail}</th>
              <th className={styles.colOutcome}>{c.outcome}</th>
            </tr>
          </thead>
          <tbody>
            {report.activities.map((a) => (
              <tr key={`${a.date}-${a.title}`}>
                <td className={styles.date}>{a.date}</td>
                <td>{a.organisation}</td>
                <td>
                  <div>{a.title}</div>
                  <div className={styles.soft}>{a.kind}</div>
                </td>
                <td>{a.detail}</td>
                <td>{a.outcome}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
