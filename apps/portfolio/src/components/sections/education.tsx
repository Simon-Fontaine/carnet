import { formatPlace } from "@carnet/core/format";
import { entriesOf } from "@carnet/core/profile";
import { ExternalLink, Section } from "@/components/section";
import { Timeline, TimelineItem } from "@/components/timeline";
import type { Content } from "@/lib/content";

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
              <h3 className={summary ? "text-2xl" : "text-xl"}>
                {say(item.title)}
              </h3>
              <p className="mt-1.5 flex flex-wrap gap-x-3 text-meta text-muted-foreground">
                <span className="font-semibold text-foreground">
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
              {summary && <p className="mt-4">{summary}</p>}
            </TimelineItem>
          );
        })}
      </Timeline>
    </Section>
  );
}
