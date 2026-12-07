import { formatPlace } from "@carnet/core/format";
import { entriesOf } from "@carnet/core/profile";
import { ExternalLink, Section } from "@/components/section";
import { Timeline, TimelineItem } from "@/components/timeline";
import type { Content } from "@/lib/content";
import styles from "./entry.module.css";

export function EducationSection({ content }: { content: Content }) {
  const { profile, say, t, locale } = content;
  return (
    <Section id="education" title={t.sections.education}>
      <Timeline>
        {entriesOf(profile, "education").map((item) => {
          const school = say(item.subtitle);
          const summary = say(item.summary);
          return (
            <TimelineItem
              key={item.id}
              period={item.period}
              lang={locale}
              present={t.labels.present}
            >
              <h3 className={summary ? styles.title : styles.titleCompact}>
                {say(item.title)}
              </h3>
              <p className={styles.meta}>
                <span className={styles.org}>
                  {item.url ? (
                    <ExternalLink href={item.url} newTabLabel={t.labels.newTab}>
                      {school}
                    </ExternalLink>
                  ) : (
                    school
                  )}
                </span>
                <span>{formatPlace(item.location, locale)}</span>
              </p>
              {summary && <p className={styles.summary}>{summary}</p>}
            </TimelineItem>
          );
        })}
      </Timeline>
    </Section>
  );
}
