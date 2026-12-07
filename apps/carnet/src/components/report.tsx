/** The job-search report: printed landscape by the browser, previewed on screen. */
import { short } from "~/lib/dates";
import { type Report, reportText } from "~/lib/report";

export function ReportDocument({ report }: { report: Report }) {
  const text = reportText(report.lang);
  const c = text.columns;
  return (
    <div
      lang={report.lang}
      className="report font-doc text-[8.6pt]/[1.32] text-doc-ink [font-variant-ligatures:none]"
    >
      <h1 className="font-doc text-[15pt] font-bold">{text.title}</h1>
      <div className="mt-1 text-[10pt] font-semibold">{report.name}</div>
      {report.lines.map((line) => (
        <div key={line} className="text-doc-soft">
          {line}
        </div>
      ))}
      <div className="text-doc-soft">
        {text.period(
          short(report.from),
          short(report.to),
          short(report.madeOn),
        )}
      </div>

      <ul className="mt-3 flex flex-col gap-0.5">
        {report.summary.map((line) => (
          <li key={line} className="flex gap-1.5">
            <span aria-hidden>•</span>
            {line}
          </li>
        ))}
      </ul>

      <h2 className="mt-5 mb-1.5 font-doc text-[11pt] font-bold">
        {text.applications}
      </h2>
      {report.rows.length === 0 ? (
        <p className="text-doc-soft">{text.none}</p>
      ) : (
        <table className="w-full border-collapse">
          <thead className="table-header-group">
            <tr className="border-b-[0.8pt] border-doc-ink text-left align-bottom">
              <th className="w-[4%] py-1 pr-2 font-semibold">{c.n}</th>
              <th className="w-[8%] py-1 pr-2 font-semibold">{c.date}</th>
              <th className="w-[17%] py-1 pr-2 font-semibold">{c.company}</th>
              <th className="w-[16%] py-1 pr-2 font-semibold">{c.position}</th>
              <th className="w-[15%] py-1 pr-2 font-semibold">{c.how}</th>
              <th className="w-[9%] py-1 pr-2 font-semibold">{c.status}</th>
              <th className="py-1 font-semibold">{c.follow}</th>
            </tr>
          </thead>
          <tbody>
            {report.rows.map((row) => (
              <tr
                key={row.n}
                className="break-inside-avoid border-b-[0.5pt] border-doc-rule align-top"
              >
                <td className="py-1.5 pr-2 tabular-nums">{row.n}</td>
                <td className="py-1.5 pr-2 whitespace-nowrap tabular-nums">
                  {row.date}
                </td>
                <td className="py-1.5 pr-2">
                  <div className="font-semibold">{row.company}</div>
                  {row.location && <div>{row.location}</div>}
                  {row.contact && (
                    <div className="text-doc-soft">{row.contact}</div>
                  )}
                </td>
                <td className="py-1.5 pr-2">
                  <div>{row.position}</div>
                  {row.reference && (
                    <div className="text-doc-soft">
                      {text.ref} {row.reference}
                    </div>
                  )}
                </td>
                <td className="py-1.5 pr-2">
                  <div>{row.kind}</div>
                  {row.channel && <div>{row.channel}</div>}
                  {row.sent && <div className="text-doc-soft">{row.sent}</div>}
                </td>
                <td className="py-1.5 pr-2">{row.status}</td>
                <td className="py-1.5">
                  {row.events.length === 0 ? (
                    <span className="text-doc-faint">{text.noAnswer}</span>
                  ) : (
                    row.events.map((e) => (
                      <div key={`${e.date}-${e.text}`}>
                        <span className="whitespace-nowrap tabular-nums">
                          {e.date}
                        </span>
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

      <h2 className="mt-6 mb-1.5 font-doc text-[11pt] font-bold break-after-avoid">
        {text.activities}
      </h2>
      {report.activities.length === 0 ? (
        <p className="text-doc-soft">{text.noActivity}</p>
      ) : (
        <table className="w-full border-collapse">
          <thead className="table-header-group">
            <tr className="border-b-[0.8pt] border-doc-ink text-left">
              <th className="w-[8%] py-1 pr-2 font-semibold">{c.date}</th>
              <th className="w-[17%] py-1 pr-2 font-semibold">
                {c.organisation}
              </th>
              <th className="w-[24%] py-1 pr-2 font-semibold">{c.activity}</th>
              <th className="py-1 pr-2 font-semibold">{c.detail}</th>
              <th className="w-[20%] py-1 font-semibold">{c.outcome}</th>
            </tr>
          </thead>
          <tbody>
            {report.activities.map((a) => (
              <tr
                key={`${a.date}-${a.title}`}
                className="break-inside-avoid border-b-[0.5pt] border-doc-rule align-top"
              >
                <td className="py-1.5 pr-2 whitespace-nowrap tabular-nums">
                  {a.date}
                </td>
                <td className="py-1.5 pr-2">{a.organisation}</td>
                <td className="py-1.5 pr-2">
                  <div>{a.title}</div>
                  <div className="text-doc-soft">{a.kind}</div>
                </td>
                <td className="py-1.5 pr-2">{a.detail}</td>
                <td className="py-1.5">{a.outcome}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
