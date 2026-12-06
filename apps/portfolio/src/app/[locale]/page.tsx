import { entriesOf } from "@carnet/core/profile";
import { notFound } from "next/navigation";
import { ContactSection } from "@/components/sections/contact";
import { EducationSection } from "@/components/sections/education";
import { ExperienceSection } from "@/components/sections/experience";
import { Hero } from "@/components/sections/hero";
import { ProjectsSection } from "@/components/sections/projects";
import { SkillsSection } from "@/components/sections/skills";
import { isLocale } from "@/i18n/config";
import { type Content, getContent } from "@/lib/content";
import { siteUrl } from "@/lib/site";

/** schema.org Person data for search engines. */
function personJsonLd(content: Content) {
  const { profile, say, locale } = content;
  const place = profile.contact.location;
  return {
    "@context": "https://schema.org",
    "@type": "Person",
    name: profile.name,
    jobTitle: content.headline.role,
    description: say(profile.summary),
    url: new URL(`/${locale}`, siteUrl).href,
    email: `mailto:${content.email}`,
    address: {
      "@type": "PostalAddress",
      addressLocality: say(place?.city),
      addressCountry: say(place?.country),
    },
    sameAs: content.social.map((link) => link.url),
    alumniOf: entriesOf(profile, "education")
      .filter((item) => item.url)
      .slice(0, 2)
      .map((item) => ({
        "@type": "EducationalOrganization",
        name: say(item.subtitle),
        url: item.url,
      })),
    knowsLanguage: content.languages.map((language) => language.name),
    knowsAbout: content.skills.flatMap((group) => group.items.map(say)),
  };
}

export default async function HomePage({ params }: PageProps<"/[locale]">) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const content = getContent(locale);
  // Escape "<" so the JSON can never close the <script> tag.
  const jsonLd = JSON.stringify(personJsonLd(content)).replace(/</g, "\\u003c");
  return (
    <>
      <script
        type="application/ld+json"
        // biome-ignore lint/security/noDangerouslySetInnerHtml: escaped JSON-LD built from our own content.
        dangerouslySetInnerHTML={{ __html: jsonLd }}
      />
      <Hero content={content} />
      <ExperienceSection content={content} />
      <ProjectsSection content={content} />
      <SkillsSection content={content} />
      <EducationSection content={content} />
      <ContactSection content={content} />
    </>
  );
}
