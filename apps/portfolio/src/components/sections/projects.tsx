import { cn } from "@carnet/core/cn";
import { formatPeriod } from "@carnet/core/format";
import { type Entry, entriesOf } from "@carnet/core/profile";
import { lowerFirst, tr } from "@carnet/core/text";
import Image from "next/image";
import type { ReactNode } from "react";
import { ExternalLink, Section, TechList } from "@/components/section";
import { BulletList, InlineList, subhead } from "@/components/ui";
import type { Content, Site } from "@/lib/content";

/** A filled surface: the facts of a featured project, each smaller project. */
const panel = "rounded-panel bg-surface p-[clamp(1.25rem,3vw,1.75rem)]";

/** One line of a featured project's facts: its label, then the value. */
function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <dt className="text-[0.875rem] font-label text-muted-foreground">
        {label}
      </dt>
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
      <p className="mt-5 flex flex-wrap gap-x-6 gap-y-1 font-semibold">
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
      <div className="grid gap-16">
        {featured.map((project, index) => {
          const screenshots = look(project).screenshots ?? [];
          return (
            <article
              key={project.id}
              aria-labelledby={`project-${project.id}`}
              className="grid items-start gap-x-12 gap-y-7 lg:grid-cols-12"
            >
              <div
                className={cn("lg:col-span-7", index % 2 === 1 && "lg:order-2")}
              >
                <h3
                  id={`project-${project.id}`}
                  className="text-[clamp(1.75rem,4vw,2.25rem)]"
                >
                  {say(project.title)}
                </h3>
                <p className="mt-4 text-lg">{say(project.summary)}</p>
                {project.highlights && (
                  <>
                    <h4 className={cn(subhead, "mt-7")}>
                      {t.labels.contribution}
                    </h4>
                    <BulletList
                      items={project.highlights.map(({ id, text }) => ({
                        id,
                        text: say(text),
                      }))}
                      className="mt-3"
                    />
                  </>
                )}
              </div>
              <div className={cn(panel, "lg:col-span-5")}>
                {screenshots.length > 0 && (
                  <div className="mb-6 grid gap-3">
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
                          className="h-auto w-full rounded-tile border border-border/60"
                        />
                      );
                    })}
                  </div>
                )}
                <dl className="grid gap-3.5">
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
          <h3 className={cn(subhead, "mt-16")}>{t.labels.moreProjects}</h3>
          <ul className="mt-5 grid gap-5 md:grid-cols-2">
            {others.map((project) => {
              const { image } = look(project);
              return (
                <li key={project.id} className={panel}>
                  <article>
                    <div className="flex items-center gap-4">
                      {image && (
                        <Image
                          src={image.src}
                          alt={say(image.alt)}
                          width={48}
                          height={48}
                          className="size-12 shrink-0 rounded-tile bg-white object-contain p-1"
                        />
                      )}
                      <div className="min-w-0">
                        <h4 className="font-display text-2xl leading-tight font-bold tracking-tight">
                          {say(project.title)}
                        </h4>
                        <p className="text-meta text-muted-foreground">
                          {[say(project.note), lowerFirst(date(project))]
                            .filter(Boolean)
                            .join(", ")}
                        </p>
                      </div>
                    </div>
                    <p className="mt-4">{say(project.summary)}</p>
                    <TechList
                      items={project.tags ?? []}
                      label={t.labels.technologies}
                      className="mt-4"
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
