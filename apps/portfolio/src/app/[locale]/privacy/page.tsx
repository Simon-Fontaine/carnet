import { cn } from "@carnet/core/cn";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { container, link } from "@/components/ui";
import { isLocale } from "@/i18n/config";
import { getContent } from "@/lib/content";
import { alternates, openGraphLocales } from "@/lib/site";
import styles from "./privacy.module.css";

export async function generateMetadata({
  params,
}: PageProps<"/[locale]/privacy">): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const { profile, t } = getContent(locale);
  return {
    title: t.privacy.title,
    description: t.privacy.description,
    alternates: alternates(locale, "/privacy"),
    // A page's own openGraph replaces the layout's, image included: point
    // back to the site's preview image.
    openGraph: {
      title: t.privacy.title,
      description: t.privacy.description,
      url: `/${locale}/privacy`,
      images: [
        {
          url: `/${locale}/opengraph-image`,
          width: 1200,
          height: 630,
          alt: profile.name,
        },
      ],
      ...openGraphLocales(locale),
    },
  };
}

export default async function PrivacyPage({
  params,
}: PageProps<"/[locale]/privacy">) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const { email, profile, t } = getContent(locale);
  const { sections } = t.privacy;
  // Each block can be linked to (the analytics card points to #analytics).
  const blocks = [
    {
      id: "owner",
      title: sections.owner.title,
      text: sections.owner.text(email),
    },
    { id: "preferences", ...sections.preferences },
    { id: "hosting", ...sections.hosting },
    { id: "analytics", ...sections.analytics },
    { id: "carnet", ...sections.carnet },
    { id: "contact", ...sections.contact },
    { id: "rights", ...sections.rights },
    { id: "source", ...sections.source },
  ];
  // Carnet's address and the code of both sites, from the profile.
  const carnet = profile.sections
    .flatMap((section) => (section.kind === "entries" ? section.entries : []))
    .find((entry) => entry.id === "carnet");

  return (
    <article className={cn(container, styles.article)}>
      <div className={styles.column}>
        <h1 className={styles.title}>{t.privacy.title}</h1>
        <p className={styles.intro}>{t.privacy.intro}</p>
        <div className={styles.blocks}>
          {blocks.map((block) => (
            <section key={block.id} id={block.id}>
              <h2 className={styles.heading}>{block.title}</h2>
              <p className={styles.text}>{block.text}</p>
            </section>
          ))}
          <section>
            <h2 className={styles.heading}>{t.privacy.resourcesTitle}</h2>
            <ul className={styles.resources}>
              <li>
                <a
                  className={link}
                  href={t.privacy.authorityUrl}
                  hrefLang={locale}
                >
                  {t.privacy.authority}
                </a>
              </li>
              <li>
                <a
                  className={link}
                  href="https://vercel.com/legal/privacy-notice"
                  hrefLang="en"
                >
                  {t.privacy.host}
                </a>
              </li>
              {carnet?.url && (
                <li>
                  <a className={link} href={`${carnet.url}/privacy`}>
                    {t.privacy.carnetPrivacy}
                  </a>
                </li>
              )}
              {carnet?.repository && (
                <li>
                  <a className={link} href={carnet.repository}>
                    {t.privacy.code}
                  </a>
                </li>
              )}
              <li>
                <a className={link} href={`mailto:${email}`}>
                  {email}
                </a>
              </li>
            </ul>
          </section>
        </div>
      </div>
    </article>
  );
}
