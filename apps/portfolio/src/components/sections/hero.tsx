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
import styles from "./hero.module.css";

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
      <div className={cn(container, styles.inner)}>
        <p className={styles.availability}>
          <span className={styles.dot} aria-hidden="true" />
          {say(site.availability)}
        </p>
        <h1 id="hero-title" className={styles.name}>
          {profile.name}
        </h1>
        <p className={styles.headline}>
          {role}
          {specialties && (
            <span className={styles.specialties}>{specialties}</span>
          )}
        </p>

        {/* On a phone the buttons and the facts come before the longer
            paragraph, so they are on the first screen. */}
        <div className={styles.body}>
          <p className={styles.summary}>{say(profile.summary)}</p>
          <p className={styles.about}>{say(site.about)}</p>

          {/* The analytics card keeps clear of these buttons (consent.tsx).
              One line from 390 px: the text buttons drop their icons on a
              phone, and the profiles wrap together, never one alone. */}
          <div className={styles.actions} data-keep-clear>
            <Link href={cvPageHref(locale)} className={buttonClass("primary")}>
              <Icon glyph={Paper} size="lg" className={styles.buttonIcon} />
              {t.actions.viewCv}
            </Link>
            <a href={`mailto:${email}`} className={buttonClass("secondary")}>
              <Icon glyph={Mail} size="lg" className={styles.buttonIcon} />
              {t.actions.contact}
            </a>
            <span className={styles.social}>
              {social.map((item) => (
                <a
                  key={item.id}
                  href={item.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={buttonClass("secondary", { icon: true })}
                  aria-label={`${socialNames[item.id]} ${t.labels.newTab}`}
                >
                  <Icon glyph={brandIcons[item.id]} size="lg" />
                </a>
              ))}
            </span>
          </div>

          <dl className={styles.facts}>
            {facts.map(({ glyph, label, value }) => (
              <div key={label} className={styles.fact}>
                <Icon glyph={glyph} size="lg" className={styles.factIcon} />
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
