/**
 * The print view's frame: a bar with "Imprimer / PDF", a short guide the
 * first time (and on demand), a word about browsers that print differently,
 * and the document itself, alone on a desk. Only the document is printed.
 */
import { cn } from "@carnet/core/cn";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { t } from "~/i18n";
import { setMeta, useMeta } from "~/lib/meta";
import { browserName, printsLikeChrome, printWhenReady } from "~/lib/print";
import { shortcuts } from "~/lib/shortcuts";
import { Link } from "~/router";
import { Icon } from "./icons";
import styles from "./print-frame.module.css";
import { RichText } from "./rich-text";
import { Button } from "./ui";

function Guide({ fileName, report }: { fileName: string; report: boolean }) {
  const browser = browserName();
  const chrome = printsLikeChrome();
  return (
    <div className={styles.guide}>
      <h2 className={styles.guideTitle}>{t("printFrame.saveAsPdf")}</h2>
      <ol className={styles.guideSteps}>
        <li>
          {t("printFrame.clickPrintPdfOrKeys", { keys: shortcuts.print })}
        </li>
        {browser === "safari" ? (
          <li>{t("printFrame.choosePdfThenSaveAs")}</li>
        ) : (
          <li>{t("printFrame.destinationSaveAsPdf")}</li>
        )}
        {browser === "firefox" ? (
          <li>
            {report
              ? t("printFrame.underMoreSettingsOrientationLandscape")
              : t("printFrame.underMoreSettingsMarginsNone")}
          </li>
        ) : browser === "safari" ? (
          <li>
            {report
              ? t("printFrame.underShowDetailsPickLandscape")
              : t("printFrame.underShowDetailsUntickPrint")}
          </li>
        ) : (
          <li>
            {report
              ? t("printFrame.keepTheSuggestedSettingsLandscape")
              : t("printFrame.keepTheSuggestedSettingsDefault")}
          </li>
        )}
        <li>
          <RichText
            id="printFrame.saveStep"
            params={{ fileName }}
            tags={{
              file: (children) => (
                <span className={styles.guideFile}>{children}</span>
              ),
            }}
          />
        </li>
      </ol>
      {!chrome && (
        <p className={styles.guideWarn}>
          <Icon name="warning" size="sm" className={styles.guideWarnIcon} />
          {t("printFrame.thisBrowserMayPrintSlightly")}
        </p>
      )}
    </div>
  );
}

export function PrintFrame({
  title,
  fileName,
  back,
  backLabel,
  report = false,
  autoPrint = false,
  children,
}: {
  /** What is printed, for the bar ("CV – Agence Néolis"). */
  title: string;
  /** The PDF's file name; also the page title, which browsers use for it. */
  fileName: string;
  back: string;
  backLabel: string;
  report?: boolean;
  /** Trigger the browser's print dialog once the page is laid out (`?auto=1`). */
  autoPrint?: boolean;
  children: ReactNode;
}) {
  const meta = useMeta();
  const [guide, setGuide] = useState(!meta.printGuideSeen && !autoPrint);
  const printedRef = useRef(false);

  useEffect(() => {
    document.title = fileName.replace(/\.pdf$/i, "");
  }, [fileName]);

  useEffect(() => {
    if (!autoPrint || printedRef.current) return;
    printedRef.current = true;
    setMeta({ printGuideSeen: true });
    void printWhenReady();
  }, [autoPrint]);

  const print = () => {
    setMeta({ printGuideSeen: true });
    void printWhenReady();
  };

  return (
    <div className={styles.root}>
      <div className={cn("print-hide", styles.bar)}>
        <div className={styles.barInner}>
          <Link href={back} className={styles.back}>
            <Icon name="arrowLeft" size="sm" />
            {backLabel}
          </Link>
          <div className={styles.title}>{title}</div>
          <Button
            variant="ghost"
            size="sm"
            aria-expanded={guide}
            onClick={() => setGuide((g) => !g)}
          >
            {t("common.help")}
          </Button>
          <Button variant="primary" icon="print" onClick={print}>
            {t("common.printPdf")}
          </Button>
        </div>
      </div>
      {guide && (
        <div className={cn("print-hide", styles.guideWrap)}>
          <Guide fileName={fileName} report={report} />
        </div>
      )}
      <div className={styles.stage}>
        <div className={styles.sheetWrap}>{children}</div>
      </div>
    </div>
  );
}
