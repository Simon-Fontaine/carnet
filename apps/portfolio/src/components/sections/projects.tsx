import { cn } from "@carnet/core/cn";
import { formatPeriod } from "@carnet/core/format";
import { type Entry, entriesOf } from "@carnet/core/profile";
import { lowerFirst, tr } from "@carnet/core/text";
import Image from "next/image";
import type { ReactNode } from "react";
import { ExternalLink, Section, TechList } from "@/components/section";
import { BulletList, InlineList, subhead } from "@/components/ui";
import type { Content, Site } from "@/lib/content";
import styles from "./projects.module.css";

/** One line of a featured project's facts: its label, then the value. */
function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <dt className={styles.factLabel}>{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

export function ProjectsSection({ content }: { content: Content }) {
  const { profile, site, say, t, locale } = content;
  const projects = entriesOf(profile, "projects");
  /** How the website shows the project, beyond the profile (site.json). */
  const look = (project: Entry): Site["projects"][string] =>
    site.projects[project.id] ?? {};
  const featured = projects.filter((project) => look(project).featured);
  const others = projects.filter((project) => !look(project).featured);
  const date = (project: Entry) =>
    project.period
      ? formatPeriod(project.period, locale, t.labels.present, "long")
      : "";

  // The demo or product page is the entry's link.
  const links = (project: Entry) =>
    (project.repository || project.url) && (
      <p className={styles.links}>
        {project.url && (
          <ExternalLink href={project.url} newTabLabel={t.labels.newTab}>
            {t.actions.demo}
          </ExternalLink>
        )}
        {project.repository && (
          <ExternalLink href={project.repository} newTabLabel={t.labels.newTab}>
            <span aria-hidden="true">{t.actions.sourceCode}</span>
            <span className="sr-only">
              {t.labels.onGithub(say(project.title))}
            </span>
          </ExternalLink>
        )}
      </p>
    );

  return (
    <Section id="projects" title={t.sections.projects}>
      {/* Featured projects: the story on one side, the facts on the other.
          The sides alternate from one project to the next. */}
      <div className={styles.featuredList}>
        {featured.map((project, index) => {
          const screenshots = look(project).screenshots ?? [];
          return (
            <article
              key={project.id}
              aria-labelledby={`project-${project.id}`}
              className={styles.featured}
            >
              <div
                className={cn(
                  styles.story,
                  index % 2 === 1 && styles.storySecond,
                )}
              >
                <h3
                  id={`project-${project.id}`}
                  className={styles.featuredTitle}
                >
                  {say(project.title)}
                </h3>
                <p className={styles.featuredSummary}>{say(project.summary)}</p>
                {project.highlights && (
                  <>
                    <h4 className={cn(subhead, styles.contributionHeading)}>
                      {t.labels.contribution}
                    </h4>
                    <BulletList
                      items={project.highlights.map(({ id, text }) => ({
                        id,
                        text: say(text),
                      }))}
                      className={styles.bullets}
                    />
                  </>
                )}
              </div>
              <div className={cn(styles.panel, styles.factsPanel)}>
                {screenshots.length > 0 && (
                  <div className={styles.screenshots}>
                    {screenshots.map((shot) => {
                      const src = tr(shot.src, locale);
                      return (
                        <Image
                          key={src}
                          src={src}
                          alt={say(shot.alt)}
                          width={1440}
                          height={900}
                          sizes="(min-width: 1024px) 26rem, 92vw"
                          className={styles.shot}
                        />
                      );
                    })}
                  </div>
                )}
                <dl className={styles.facts}>
                  <Fact label={t.labels.context}>{say(project.note)}</Fact>
                  {project.period && (
                    <Fact label={t.labels.date}>{date(project)}</Fact>
                  )}
                  <Fact label={t.labels.technologies}>
                    <InlineList items={project.tags ?? []} />
                  </Fact>
                </dl>
                {links(project)}
              </div>
            </article>
          );
        })}
      </div>

      {others.length > 0 && (
        <>
          <h3 className={cn(subhead, styles.othersHeading)}>
            {t.labels.moreProjects}
          </h3>
          <ul className={styles.othersGrid}>
            {others.map((project) => {
              const { image } = look(project);
              return (
                <li key={project.id} className={styles.panel}>
                  <article>
                    <div className={styles.otherHeader}>
                      {image && (
                        <Image
                          src={image.src}
                          alt={say(image.alt)}
                          width={48}
                          height={48}
                          className={styles.logo}
                        />
                      )}
                      <div className={styles.otherMetaWrap}>
                        <h4 className={styles.otherTitle}>
                          {say(project.title)}
                        </h4>
                        <p className={styles.otherSubtitle}>
                          {[say(project.note), lowerFirst(date(project))]
                            .filter(Boolean)
                            .join(", ")}
                        </p>
                      </div>
                    </div>
                    <p className={styles.otherSummary}>
                      {say(project.summary)}
                    </p>
                    <TechList
                      items={project.tags ?? []}
                      label={t.labels.technologies}
                      className={styles.otherTech}
                    />
                    {links(project)}
                  </article>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </Section>
  );
}
