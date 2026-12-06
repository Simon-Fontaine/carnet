/**
 * The A4 pages of the "Classique" template. Carnet edits and prints them; the
 * portfolio shows its public CV with them. What you see in the editor is what
 * the browser prints.
 *
 * Sizes are in points, as in print. No ligatures and no hyphenation:
 * applicant tracking systems read the text as written. The classes `paper`,
 * `paper-cv`, `paper-letter` and `paper-body` are hooks for printing and for
 * the editor (pagination, outline links); `data-block` names each block.
 *
 * One page by default (the portfolio's CV). `paged`, for Carnet: the content
 * flows on as many pages as it needs, and `data-unit` marks the blocks a page
 * may start with (never split; "keep" goes with the block after it).
 */
import type { CSSProperties, ElementType, ReactNode } from "react";
import { cn } from "./cn.ts";
import {
  type CvView,
  DEFAULT_ACCENT,
  type EntryView,
  type Field,
  type HeaderView,
  type SectionView,
} from "./cv.ts";
import { labelsFor } from "./labels.ts";
import type { LetterView } from "./letter.ts";
import { type Lang, typeset } from "./text.ts";

/** What the editor needs to make a text editable in place. */
export interface EditableText {
  as: ElementType;
  className?: string;
  field: Field;
  block: string;
  placeholder: string;
  multiline?: boolean;
  onEnter?: (before: string, after: string) => void;
  onBackspaceAtStart?: (text: string) => void;
}

/** Hooks the editor passes to the page. */
export interface PageEditing {
  lang: Lang;
  /** Renders one editable text (Carnet's contenteditable field). */
  renderText: (props: EditableText) => ReactNode;
  /** CV: Enter in a bullet adds a bullet after it. */
  onBulletEnter?: (
    block: string,
    bulletId: string,
    before: string,
    after: string,
  ) => void;
  onBulletBackspace?: (block: string, bulletId: string, text: string) => void;
  /** Letter: Enter splits a paragraph, Backspace at its start joins it. */
  onParagraphEnter?: (id: string, before: string, after: string) => void;
  onParagraphBackspace?: (id: string, text: string) => void;
  onDateClick?: (el: HTMLElement) => void;
  /** CV: clicking dates or place opens the inline entry details popover. */
  onEntryMetaClick?: (
    sectionId: string,
    entryId: string,
    el: HTMLElement,
  ) => void;
  /** Editor-only floating controls (position: absolute, zero print/flow height). */
  renderSectionBar?: (
    sectionId: string,
    kind: SectionView["kind"],
  ) => ReactNode;
  renderEntryBar?: (sectionId: string, entryId: string) => ReactNode;
  renderSkillBar?: (sectionId: string, groupId: string) => ReactNode;
  renderParagraphBar?: (paragraphId: string) => ReactNode;
  /** Class of the place-and-date button (looks like the editable texts). */
  dateClass?: string;
  /** Hints shown in empty texts, in the editor's language. */
  placeholders: Record<
    | "headline"
    | "newBullet"
    | "recipient"
    | "placeDate"
    | "subject"
    | "greeting"
    | "paragraph"
    | "closing",
    string
  >;
}

/** How the page is shown: printed (links), edited, previewed, or as a thumbnail. */
interface Mode {
  lang: Lang;
  edit?: PageEditing;
  /** Thumbnails sit inside links: they render without any <a>. */
  links: boolean;
  /** The block pointed at (outline hover). */
  highlight?: string | null;
  /** Blocks with changes proposed by the assistant. */
  marks?: ReadonlySet<string>;
  paged?: boolean;
}

interface PaperProps {
  edit?: PageEditing;
  links?: boolean;
  highlight?: string | null;
  marks?: ReadonlySet<string>;
  /**
   * As many pages as the content needs: the page grows, transparent, and
   * Carnet places the breaks and draws the sheets behind it.
   */
  paged?: boolean;
}

/** The sheet: one A4 page, or the flow of a paged document. */
const sheet = (paged: boolean, kind: string) =>
  cn(
    "paper relative w-[210mm] overflow-hidden bg-paper font-doc text-doc-ink [font-kerning:normal] [font-variant-ligatures:none] font-features-['liga'_0,'clig'_0,'dlig'_0] break-normal hyphens-manual text-wrap [&_p]:text-wrap",
    paged ? "min-h-[297mm] overflow-visible bg-transparent" : "h-[297mm]",
    kind,
  );

/**
 * A block a page may start with, in a paged document. Its first child never
 * has a top margin, so printed, the sheet's top margin can go above it.
 */
const unit = (mode: Mode, keep = false) =>
  mode.paged ? { "data-unit": keep ? "keep" : "" } : undefined;

/** The accent only goes inline when it differs from the default ink. */
const accentStyle = (accent: string): CSSProperties | undefined =>
  accent && accent.toLowerCase() !== DEFAULT_ACCENT
    ? ({ "--doc-accent": accent } as CSSProperties)
    : undefined;
const accentText = "text-[var(--doc-accent,var(--color-doc-ink))]";
const accentBorder = "border-[var(--doc-accent,var(--color-doc-ink))]";

const entryClass = "mb-[5pt] break-inside-avoid";
const row = "flex items-baseline justify-between gap-[12pt]";
const aside = "shrink-0 text-right whitespace-nowrap text-doc-muted";

function T({
  field,
  mode,
  block,
  as,
  className,
  placeholder,
  multiline,
  onEnter,
  onBackspaceAtStart,
}: {
  field: Field;
  mode: Mode;
  block: string;
  as?: ElementType;
  className?: string;
  placeholder?: string;
  multiline?: boolean;
  onEnter?: (before: string, after: string) => void;
  onBackspaceAtStart?: (text: string) => void;
}) {
  const Tag = as ?? "span";
  const edit = mode.edit;
  if (!edit) {
    const text = typeset(field.value, mode.lang);
    return className || as ? <Tag className={className}>{text}</Tag> : text;
  }
  return edit.renderText({
    as: Tag,
    className,
    field,
    block,
    placeholder: placeholder ?? "…",
    multiline,
    onEnter,
    onBackspaceAtStart,
  });
}

/** A link in the PDF; plain text while editing (a click must not navigate). */
function Linked({
  url,
  mode,
  children,
}: {
  url?: string;
  mode: Mode;
  children: ReactNode;
}) {
  if (!url || mode.edit || !mode.links) return <>{children}</>;
  return <a href={url}>{children}</a>;
}

/** The block the editor points at gets a soft tint; proposed changes a blue one. */
const blockClass = (mode: Mode, block: string, base?: string) =>
  cn(
    base,
    mode.marks?.has(block) &&
      "rounded-[2pt] bg-proposal/8 ring-[3pt] ring-proposal/12",
    mode.highlight === block &&
      "rounded-[2pt] bg-mark/7 ring-[3pt] ring-mark/7",
  );

function Header({ header, mode }: { header: HeaderView; mode: Mode }) {
  return (
    <header
      data-block="header"
      className={blockClass(
        mode,
        "header",
        header.photo
          ? "flex items-start justify-between gap-[14pt]"
          : undefined,
      )}
    >
      <div className="min-w-0">
        <div className={cn("text-[21pt]/[1.1] font-bold", accentText)}>
          {header.name}
        </div>
        <T
          field={header.headline}
          mode={mode}
          block="header"
          as="div"
          className="mt-[2pt] text-[11pt] text-doc-muted"
          placeholder={mode.edit?.placeholders.headline}
        />
        <div className="mt-[6pt] text-[9pt]/[1.3]">
          {header.lines.map((line) => (
            <div
              key={line.map((c) => c.label).join("|")}
              className="not-first:mt-[1pt]"
            >
              {line.map((contact, index) => (
                <span key={contact.label}>
                  {index > 0 && (
                    <span className="mx-[5pt] text-doc-muted">|</span>
                  )}
                  <Linked url={contact.url} mode={mode}>
                    {contact.label}
                  </Linked>
                </span>
              ))}
            </div>
          ))}
        </div>
      </div>
      {header.photo && (
        <img
          src={header.photo}
          alt=""
          className="size-[64pt] shrink-0 rounded-[4pt] object-cover"
        />
      )}
    </header>
  );
}

function Entry({ entry, mode }: { entry: EntryView; mode: Mode }) {
  const b = entry.block;
  const [sid] = b.split(":");
  const edit = mode.edit;
  return (
    <div
      data-block={b}
      {...unit(mode)}
      className={blockClass(
        mode,
        b,
        cn(entryClass, edit && "group/entry relative"),
      )}
    >
      {edit?.renderEntryBar?.(sid, entry.id)}
      <div className={row}>
        <div className="min-w-0">
          <Linked url={entry.titleUrl} mode={mode}>
            <T
              field={entry.title}
              mode={mode}
              block={b}
              className="text-[10.2pt] font-bold"
            />
          </Linked>
          {entry.note && (
            <span className="italic">
              {" – "}
              <T field={entry.note} mode={mode} block={b} />
            </span>
          )}
        </div>
        {entry.period &&
          (edit?.onEntryMetaClick ? (
            <button
              type="button"
              onClick={(e) =>
                edit.onEntryMetaClick?.(sid, entry.id, e.currentTarget)
              }
              className={cn(aside, edit.dateClass)}
            >
              {entry.period}
            </button>
          ) : (
            <span className={aside}>{entry.period}</span>
          ))}
      </div>
      {(entry.subtitle || entry.place) && (
        <div className={row}>
          <span className="min-w-0 italic">
            {entry.subtitle && (
              <Linked url={entry.subtitleUrl} mode={mode}>
                <T field={entry.subtitle} mode={mode} block={b} />
              </Linked>
            )}
          </span>
          {entry.place &&
            (edit?.onEntryMetaClick ? (
              <button
                type="button"
                onClick={(e) =>
                  edit.onEntryMetaClick?.(sid, entry.id, e.currentTarget)
                }
                className={cn(aside, edit.dateClass)}
              >
                {entry.place}
              </button>
            ) : (
              <span className={aside}>{entry.place}</span>
            ))}
        </div>
      )}
      {entry.tags && (
        <T
          field={entry.tags}
          mode={mode}
          block={b}
          as="div"
          className="text-doc-muted italic"
        />
      )}
      {entry.summary && (
        <T
          field={entry.summary}
          mode={mode}
          block={b}
          as="div"
          className="mt-[1.5pt]"
        />
      )}
      {entry.bullets.length > 0 && (
        <div className="mt-[1.5pt]">
          {entry.bullets
            .filter((bullet) => edit || bullet.text.value.trim())
            .map((bullet) => (
              <div key={bullet.id} className="mt-[0.6pt] flex">
                <span className="w-[9pt] shrink-0 pl-[1pt]">•</span>
                <T
                  field={bullet.text}
                  mode={mode}
                  block={b}
                  as="span"
                  className="min-w-0 flex-1"
                  placeholder={
                    bullet.local ? edit?.placeholders.newBullet : undefined
                  }
                  onEnter={
                    edit?.onBulletEnter
                      ? (before, after) =>
                          edit.onBulletEnter?.(b, bullet.id, before, after)
                      : undefined
                  }
                  onBackspaceAtStart={
                    edit?.onBulletBackspace
                      ? (text) => edit.onBulletBackspace?.(b, bullet.id, text)
                      : undefined
                  }
                />
              </div>
            ))}
        </div>
      )}
    </div>
  );
}

export function CvPaper({
  view,
  edit,
  links = true,
  highlight,
  marks,
  paged = false,
}: PaperProps & { view: CvView }) {
  const mode: Mode = {
    lang: view.lang,
    edit,
    links,
    highlight,
    marks,
    paged,
  };
  const labels = labelsFor(view.lang);
  return (
    <div
      className={sheet(
        paged,
        "paper-cv px-[32pt] pt-[28pt] pb-[18pt] text-[9.3pt]/[1.26]",
      )}
      style={accentStyle(view.accent)}
      lang={view.lang}
    >
      <div className="paper-body">
        <Header header={view.header} mode={mode} />
        {view.sections.map((section) => {
          const block = `section:${section.id}`;
          return (
            <section
              key={section.id}
              data-block={block}
              {...unit(mode, true)}
              className="mt-[8pt]"
            >
              <div className={cn(edit && "group/section relative")}>
                {edit?.renderSectionBar?.(section.id, section.kind)}
                <T
                  field={section.title}
                  mode={mode}
                  block={block}
                  as="h2"
                  className={cn(
                    // The host app's heading styles must not leak in.
                    "mb-[4.5pt] border-b-[0.8pt] pb-[1.5pt] font-doc text-[9.8pt] leading-[inherit] font-bold tracking-[0.5pt] text-wrap uppercase break-after-avoid",
                    accentText,
                    accentBorder,
                  )}
                />
              </div>
              {(section.kind === "summary" || section.kind === "text") && (
                <div
                  data-block={
                    section.id === "summary" ? "summary" : `${section.id}:text`
                  }
                  {...unit(mode)}
                  className={blockClass(
                    mode,
                    section.id === "summary" ? "summary" : `${section.id}:text`,
                    entryClass,
                  )}
                >
                  <T
                    field={section.text}
                    mode={mode}
                    block={
                      section.id === "summary"
                        ? "summary"
                        : `${section.id}:text`
                    }
                    as="div"
                    className="whitespace-pre-line"
                    multiline
                  />
                </div>
              )}
              {section.kind === "entries" &&
                section.entries.map((entry) => (
                  <Entry key={entry.id} entry={entry} mode={mode} />
                ))}
              {section.kind === "skills" &&
                section.lines.map((line) => (
                  <div
                    key={line.id}
                    data-block={line.block}
                    {...unit(mode)}
                    className={blockClass(
                      mode,
                      line.block,
                      cn("mb-[1.4pt]", edit && "group/skill relative"),
                    )}
                  >
                    {edit?.renderSkillBar?.(section.id, line.id)}
                    <span className="font-bold">
                      <T field={line.label} mode={mode} block={line.block} />
                      {labels.colon.trimEnd()}
                    </span>{" "}
                    <T field={line.value} mode={mode} block={line.block} />
                  </div>
                ))}
            </section>
          );
        })}
      </div>
    </div>
  );
}

const plain = (key: string, value: string): Field => ({
  key,
  value,
  base: value,
  adapted: false,
});

export function LetterPaper({
  view,
  edit,
  links = true,
  highlight,
  marks,
  paged = false,
}: PaperProps & { view: LetterView }) {
  const mode: Mode = {
    lang: view.lang,
    edit,
    links,
    highlight,
    marks,
    paged,
  };
  const colon = labelsFor(view.lang).colon;
  return (
    <div
      className={sheet(
        paged,
        "paper-letter px-[56pt] py-[36pt] text-[10.4pt]/[1.38]",
      )}
      style={accentStyle(view.accent)}
      lang={view.lang}
    >
      <div className="paper-body">
        <Header header={view.header} mode={mode} />
        <div className="mt-[30pt] flex justify-between gap-[24pt]">
          <div
            data-block="recipient"
            className={blockClass(mode, "recipient", "min-w-0")}
          >
            <T
              field={plain("recipient", view.recipient)}
              mode={mode}
              block="recipient"
              as="div"
              className="whitespace-pre-line"
              placeholder={edit?.placeholders.recipient}
              multiline
            />
          </div>
          {edit?.onDateClick ? (
            <button
              type="button"
              className={cn(edit.dateClass, "shrink-0 text-right")}
              onClick={(e) => edit.onDateClick?.(e.currentTarget)}
            >
              {view.placeDate || edit.placeholders.placeDate}
            </button>
          ) : (
            <div className="shrink-0 text-right">{view.placeDate}</div>
          )}
        </div>
        <p
          data-block="subject"
          {...unit(mode, true)}
          className={blockClass(mode, "subject", "mt-[22pt] font-bold")}
        >
          {view.subjectLabel}
          {colon}
          <T
            field={plain("subject", view.subject)}
            mode={mode}
            block="subject"
            placeholder={edit?.placeholders.subject}
          />
        </p>
        <div
          data-block="greeting"
          {...unit(mode, true)}
          className={blockClass(mode, "greeting", "mt-[18pt]")}
        >
          <T
            field={plain("greeting", view.greeting)}
            mode={mode}
            block="greeting"
            as="p"
            placeholder={edit?.placeholders.greeting}
          />
        </div>
        {view.paragraphs.map((paragraph) => {
          const block = `p:${paragraph.id}`;
          if (!mode.edit && !paragraph.text.trim()) return null;
          return (
            <div
              key={paragraph.id}
              data-block={block}
              {...unit(mode)}
              className={blockClass(
                mode,
                block,
                cn("mt-[9pt]", edit && "group/para relative"),
              )}
            >
              {edit?.renderParagraphBar?.(paragraph.id)}
              <T
                field={plain(block, paragraph.text)}
                mode={mode}
                block={block}
                as="p"
                placeholder={edit?.placeholders.paragraph}
                onEnter={
                  edit?.onParagraphEnter
                    ? (before, after) =>
                        edit.onParagraphEnter?.(paragraph.id, before, after)
                    : undefined
                }
                onBackspaceAtStart={
                  edit?.onParagraphBackspace
                    ? (text) => edit.onParagraphBackspace?.(paragraph.id, text)
                    : undefined
                }
              />
            </div>
          );
        })}
        {/* The closing and the signature stay on one page. */}
        <div {...unit(mode)} className="mt-[14pt]">
          <div data-block="closing" className={blockClass(mode, "closing")}>
            <T
              field={plain("closing", view.closing)}
              mode={mode}
              block="closing"
              as="p"
              placeholder={edit?.placeholders.closing}
            />
          </div>
          <T
            field={plain("signature", view.signature)}
            mode={mode}
            block="signature"
            as="p"
            className="mt-[22pt] font-bold"
          />
        </div>
      </div>
    </div>
  );
}
