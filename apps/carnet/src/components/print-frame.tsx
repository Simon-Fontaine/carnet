/**
 * The print view's frame: a bar with "Imprimer / PDF", a short guide the
 * first time (and on demand), a word about browsers that print differently,
 * and the document itself, alone on a desk. Only the document is printed.
 */
import { type ReactNode, useEffect, useState } from "react";
import { t } from "~/i18n";
import { setMeta, useMeta } from "~/lib/meta";
import { browserName, printsLikeChrome, printWhenReady } from "~/lib/print";
import { Link } from "~/router";
import { Icon } from "./icons";
import { Button } from "./ui";

function Guide({ fileName, report }: { fileName: string; report: boolean }) {
  const browser = browserName();
  const chrome = printsLikeChrome();
  return (
    <div className="mx-auto mt-4 max-w-2xl rounded-lg border border-line bg-surface p-5 text-base shadow-sm">
      <h2 className="mb-2 font-semibold">
        {t("Enregistrer en PDF", "Save as PDF")}
      </h2>
      <ol className="flex list-decimal flex-col gap-1 pl-5 text-ink-2">
        <li>
          {t(
            "Cliquez sur « Imprimer / PDF » (ou Ctrl+P, ⌘P sur Mac).",
            'Click "Print / PDF" (or Ctrl+P, ⌘P on a Mac).',
          )}
        </li>
        {browser === "safari" ? (
          <li>
            {t(
              "Choisissez « PDF » puis « Enregistrer au format PDF », en bas à gauche.",
              'Choose "PDF", then "Save as PDF", bottom left.',
            )}
          </li>
        ) : (
          <li>
            {t(
              "Destination : « Enregistrer au format PDF ».",
              'Destination: "Save as PDF".',
            )}
          </li>
        )}
        {browser === "firefox" ? (
          <li>
            {report
              ? t(
                  "Dans « Plus de paramètres » : orientation « Paysage », marges par défaut, et décochez « Imprimer les en-têtes et pieds de page ».",
                  'Under "More settings": orientation "Landscape", default margins, and untick "Print headers and footers".',
                )
              : t(
                  "Dans « Plus de paramètres » : marges « Aucune » et décochez « Imprimer les en-têtes et pieds de page ».",
                  'Under "More settings": margins "None", and untick "Print headers and footers".',
                )}
          </li>
        ) : browser === "safari" ? (
          <li>
            {report
              ? t(
                  "Dans « Afficher les détails », choisissez l'orientation paysage et décochez « Imprimer les en-têtes et pieds de page ».",
                  'Under "Show details", pick landscape orientation and untick "Print headers and footers".',
                )
              : t(
                  "Dans « Afficher les détails », décochez « Imprimer les en-têtes et pieds de page ».",
                  'Under "Show details", untick "Print headers and footers".',
                )}
          </li>
        ) : (
          <li>
            {report
              ? t(
                  "Gardez les réglages proposés (paysage, marges par défaut).",
                  "Keep the suggested settings (landscape, default margins).",
                )
              : t(
                  "Gardez les réglages proposés : marges par défaut, échelle 100 %.",
                  "Keep the suggested settings: default margins, 100% scale.",
                )}
          </li>
        )}
        <li>
          {t(
            "Enregistrez : le nom du fichier est déjà prêt,",
            "Save: the file name is ready,",
          )}{" "}
          <span className="font-medium break-all text-ink">{fileName}</span>.
        </li>
      </ol>
      {!chrome && (
        <p className="mt-3 flex items-start gap-2 rounded-md bg-amber-soft px-3 py-2 text-ink-2">
          <Icon
            name="warning"
            size="sm"
            className="mt-0.5 shrink-0 text-amber"
          />
          {t(
            "Ce navigateur peut imprimer un peu différemment (marges, en-têtes, liens). Pour un PDF exactement comme à l'écran, utilisez Chrome ou Edge sur un ordinateur.",
            "This browser may print slightly differently (margins, headers, links). For a PDF exactly as on screen, use Chrome or Edge on a computer.",
          )}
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
  children,
}: {
  /** What is printed, for the bar ("CV – Agence Néolis"). */
  title: string;
  /** The PDF's file name; also the page title, which browsers use for it. */
  fileName: string;
  back: string;
  backLabel: string;
  report?: boolean;
  children: ReactNode;
}) {
  const meta = useMeta();
  const [guide, setGuide] = useState(!meta.printGuideSeen);

  useEffect(() => {
    document.title = fileName.replace(/\.pdf$/i, "");
  }, [fileName]);

  const print = () => {
    setMeta({ printGuideSeen: true });
    void printWhenReady();
  };

  return (
    <div className="min-h-dvh bg-desk print:min-h-0 print:bg-transparent">
      <div className="print-hide sticky top-0 z-10 border-b border-line bg-bg/95 backdrop-blur">
        <div className="mx-auto flex max-w-300 flex-wrap items-center gap-3 px-4 py-2.5 sm:px-6 lg:px-10">
          <Link
            href={back}
            className="flex h-8 items-center gap-1.5 rounded-md px-2 text-ink-2 transition-colors hover:bg-hover hover:text-ink"
          >
            <Icon name="arrowLeft" size="sm" />
            {backLabel}
          </Link>
          <div className="min-w-0 flex-1 truncate text-sm text-ink-3">
            {title}
          </div>
          <Button
            variant="ghost"
            size="sm"
            aria-expanded={guide}
            onClick={() => setGuide((g) => !g)}
          >
            {t("Aide", "Help")}
          </Button>
          <Button variant="primary" icon="print" onClick={print}>
            {t("Imprimer / PDF", "Print / PDF")}
          </Button>
        </div>
      </div>
      {guide && (
        <div className="print-hide px-4">
          <Guide fileName={fileName} report={report} />
        </div>
      )}
      <div className="overflow-x-auto px-4 py-8 print:overflow-visible print:p-0">
        <div className="mx-auto w-fit">{children}</div>
      </div>
    </div>
  );
}
