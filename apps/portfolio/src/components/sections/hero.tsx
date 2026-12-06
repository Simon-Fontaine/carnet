import { cn } from "@carnet/core/cn";
import { formatPlace } from "@carnet/core/format";
import { Icon } from "@carnet/core/icon";
import {
  GraduationHat,
  Mail,
  MapPin,
  Paper,
  TextBubble,
} from "@carnet/core/papicons";
import { entriesOf } from "@carnet/core/profile";
import { lowerFirst } from "@carnet/core/text";
import Link from "next/link";
import { brandIcons, socialNames } from "@/components/icons";
import { buttonClass, container } from "@/components/ui";
import type { Content } from "@/lib/content";
import { cvPageHref } from "@/lib/cv";

export function Hero({ content }: { content: Content }) {
  const { profile, site, say, t, locale, email, social } = content;
  const { role, specialties } = content.headline;
  const degree = entriesOf(profile, "education")[0];
  const school = say(degree?.subtitle);
  const graduation = degree?.period?.end ?? degree?.period?.start;
  // "Français, anglais (C1)": the level only when it is a CEFR level, and
  // French writes language names in lower case inside a list.
  const languages = content.languages
    .map(({ name, level }, index) => {
      const shown = index > 0 && locale === "fr" ? lowerFirst(name) : name;
      const cefr = /\b[ABC][12]\b/.exec(level)?.[0];
      return cefr ? `${shown} (${cefr})` : shown;
    })
    .join(", ");
  // The facts a recruiter looks for first.
  const facts = [
    {
      glyph: MapPin,
      label: t.hero.basedIn,
      value: formatPlace(profile.contact.location, locale),
    },
    { glyph: TextBubble, label: t.hero.languages, value: languages },
    ...(degree
      ? [
          {
            glyph: GraduationHat,
            label: t.hero.graduated,
            value:
              graduation && graduation !== "present"
                ? `${school}, ${graduation.slice(0, 4)}`
                : school,
          },
        ]
      : []),
  ];

  return (
    <section id="top" aria-labelledby="hero-title" tabIndex={-1}>
      <div
        className={cn(
          container,
          "pt-[clamp(3rem,9vw,6.5rem)] pb-[clamp(2rem,5vw,3.5rem)]",
        )}
      >
        <p className="flex items-center gap-2.5 font-semibold">
          <span
            className="size-2.5 shrink-0 rounded-full bg-success"
            aria-hidden="true"
          />
          {say(site.availability)}
        </p>
        <h1
          id="hero-title"
          className="mt-5 text-[clamp(3rem,10vw,6rem)] leading-none font-extrabold tracking-[-0.03em]"
        >
          {profile.name}
        </h1>
        <p className="mt-6 font-display text-[clamp(1.375rem,3vw,1.75rem)] leading-tight font-semibold tracking-snug">
          {role}
          {specialties && (
            <span className="mt-1 block text-muted-foreground">
              {specialties}
            </span>
          )}
        </p>

        {/* On a phone the buttons and the facts come before the longer
            paragraph, so they are on the first screen. */}
        <div className="mt-8 flex flex-col">
          <p className="max-w-2xl text-lg leading-relaxed">
            {say(profile.summary)}
          </p>
          <p className="order-2 mt-8 max-w-2xl leading-relaxed text-muted-foreground sm:order-none sm:mt-4">
            {say(site.about)}
          </p>

          {/* The analytics card keeps clear of these buttons (consent.tsx).
              One line from 390 px: the text buttons drop their icons on a
              phone, and the profiles wrap together, never one alone. */}
          <div
            className="mt-8 flex flex-wrap items-center gap-2.5 sm:mt-9"
            data-keep-clear
          >
            <Link href={cvPageHref(locale)} className={buttonClass("primary")}>
              <Icon glyph={Paper} size="lg" className="max-sm:hidden" />
              {t.actions.viewCv}
            </Link>
            <a href={`mailto:${email}`} className={buttonClass("secondary")}>
              <Icon glyph={Mail} size="lg" className="max-sm:hidden" />
              {t.actions.contact}
            </a>
            <span className="flex gap-2.5">
              {social.map((link) => (
                <a
                  key={link.id}
                  href={link.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={buttonClass("secondary", { icon: true })}
                  aria-label={`${socialNames[link.id]} ${t.labels.newTab}`}
                >
                  <Icon glyph={brandIcons[link.id]} size="lg" />
                </a>
              ))}
            </span>
          </div>

          <dl className="order-1 mt-8 flex flex-wrap gap-x-8 gap-y-3 sm:order-none sm:mt-12">
            {facts.map(({ glyph, label, value }) => (
              <div key={label} className="flex items-center gap-2.5">
                <Icon glyph={glyph} size="lg" className="text-accent" />
                <dt className="sr-only">{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
        </div>
      </div>
    </section>
  );
}
