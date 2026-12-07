/** The job-search report alone, printed landscape (several pages if needed). */
import { useEffect } from "react";
import { PrintFrame } from "~/components/print-frame";
import { ReportDocument } from "~/components/report";
import { t } from "~/i18n";
import { short } from "~/lib/dates";
import { setPageFooter } from "~/lib/print";
import { buildReport, reportFile, reportText } from "~/lib/report";
import { useStore } from "~/lib/store";
import { useSearchParams } from "~/router";
import { readPeriod } from "../report/period";

export default function PrintReport() {
  const store = useStore();
  const params = useSearchParams();
  const { from, to } = readPeriod(params, store);
  const report = buildReport(store, from, to);
  const text = reportText(report.lang);
  const footer = `${report.name} · ${text.period(short(from), short(to), short(report.madeOn))}`;

  useEffect(
    () => setPageFooter(footer, text.pagePrefix),
    [footer, text.pagePrefix],
  );

  return (
    <PrintFrame
      title={text.title}
      fileName={reportFile(report, "pdf")}
      back={`/report?from=${from}&to=${to}`}
      backLabel={t("nav.record")}
      report
      autoPrint={params.get("auto") === "1"}
    >
      <div className="w-[277mm] bg-paper p-[12mm] shadow-paper print:w-auto print:p-0 print:shadow-none">
        <ReportDocument report={report} />
      </div>
    </PrintFrame>
  );
}
