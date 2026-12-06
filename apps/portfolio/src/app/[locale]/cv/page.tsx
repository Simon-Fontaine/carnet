import { cn } from "@carnet/core/cn";
import { resolveCv } from "@carnet/core/cv";
import { Icon } from "@carnet/core/icon";
import { stem } from "@carnet/core/names";
import { CvPaper } from "@carnet/core/paper";
import { ArrowDownBox, ArrowLeft } from "@carnet/core/papicons";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { buttonClass, container, link } from "@/components/ui";
import { isLocale } from "@/i18n/config";
import { getContent } from "@/lib/content";
import { cvFileName, cvHref } from "@/lib/cv";
import { alternates } from "@/lib/site";
import { PrintButton, PrintTitle } from "./print-title";
import "@fontsource/source-sans-3/400.css";
import "@fontsource/source-sans-3/400-italic.css";
import "@fontsource/source-sans-3/700.css";

export async function generateMetadata({
  params,
}: PageProps<"/[locale]/cv">): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const { t } = getContent(locale);
  return {
    title: t.cv.title,
    description: t.cv.description,
    alternates: alternates(locale, "/cv"),
    // The PDFs are kept out of search results; so is their preview.
    robots: { index: false, follow: true },
  };
}

/**
 * The public CV, rendered with the same template as Carnet from the same
 * profile. The two PDFs in public/cv are printed from this page (Chrome or
 * Edge, "Save as PDF"); the build warns when they are older than the profile.
 */
export default async function CvPage({ params }: PageProps<"/[locale]/cv">) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const { profile, site, t } = getContent(locale);
  const view = resolveCv(site.cv, profile, locale);

  return (
    <div className={cn(container, "py-16 sm:py-24 print:max-w-none print:p-0")}>
      <PrintTitle title={stem(cvFileName(locale))} />
      <div className="cv-chrome flex flex-col gap-6">
        <Link
          href={`/${locale}`}
          className={cn(
            link,
            "inline-flex w-fit items-center gap-2 text-sm text-muted-foreground hover:text-foreground",
          )}
        >
          <Icon glyph={ArrowLeft} size="sm" />
          {t.cv.back}
        </Link>
        <div className="flex flex-wrap items-end justify-between gap-6">
          <div>
            <h1 className="text-4xl sm:text-5xl">{t.cv.title}</h1>
            <p className="mt-4 text-lg text-muted-foreground">
              {t.cv.description}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <a
              href={cvHref(locale)}
              download
              className={buttonClass("primary")}
            >
              <Icon glyph={ArrowDownBox} size="lg" />
              {t.cv.download}
            </a>
            <PrintButton
              label={t.cv.print}
              className={buttonClass("secondary")}
            />
          </div>
        </div>
      </div>
      <div className="mt-10 overflow-hidden print:m-0 print:overflow-visible">
        <div className="cv-sheet w-fit shadow-[0_1px_2px_rgb(40_28_12/0.08),0_10px_30px_-8px_rgb(40_28_12/0.18)] [zoom:0.43] min-[480px]:[zoom:0.56] sm:[zoom:0.78] md:[zoom:1]">
          <CvPaper view={view} />
        </div>
      </div>
    </div>
  );
}
