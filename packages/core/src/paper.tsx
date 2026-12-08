/**
 * The A4 pages of the "Classique" template. Carnet edits and prints them; the
 * portfolio shows its public CV with them. What you see in the editor is what
 * the browser prints.
 *
 * Sizes are in points, as in print. No ligatures and no hyphenation:
 * applicant tracking systems read the text as written. Semantic `.paper*`
 * classes live in `paper.css`; `data-block` names each block.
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
  cn("paper", paged && "paper-paged", kind);

/**
 * A block a page may start with, in a paged document. Its first child never
 * has a top margin, so printed, the sheet's top margin can go above it.
 */
const unit = (mode: Mode, keep = false) =>
  mode.paged ? { "data-unit": keep ? "keep" : "" } : undefined;

/** Block identity plus optional proposal mark / outline highlight attributes. */
const blockAttrs = (mode: Mode, block: string) => ({
  "data-block": block,
  "data-marked": mode.marks?.has(block) ? "" : undefined,
  "data-highlighted": mode.highlight === block ? "" : undefined,
});

/** The accent only goes inline when it differs from the default ink. */
const accentStyle = (accent: string): CSSProperties | undefined =>
  accent && accent.toLowerCase() !== DEFAULT_ACCENT
    ? ({ "--doc-accent": accent } as CSSProperties)
    : undefined;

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

function Header({ header, mode }: { header: HeaderView; mode: Mode }) {
  return (
    <header
      {...blockAttrs(mode, "header")}
      className={cn("paper-header", header.photo && "paper-header-photo")}
    >
      <div className="paper-header-main">
        <div className="paper-name">{header.name}</div>
        <T
          field={header.headline}
          mode={mode}
          block="header"
          as="div"
          className="paper-headline"
          placeholder={mode.edit?.placeholders.headline}
        />
        <div className="paper-contacts">
          {header.lines.map((line) => (
            <div
              key={line.map((c) => c.label).join("|")}
              className="paper-contact-line"
            >
              {line.map((contact, index) => (
                <span key={contact.label}>
                  {index > 0 && <span className="paper-contact-sep">|</span>}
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
        <img src={header.photo} alt="" className="paper-photo" />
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
      {...blockAttrs(mode, b)}
      {...unit(mode)}
      data-editable={edit ? "" : undefined}
      className="paper-entry"
    >
      {edit?.renderEntryBar?.(sid, entry.id)}
      <div className="paper-row">
        <div className="paper-row-main">
          <Linked url={entry.titleUrl} mode={mode}>
            <T
              field={entry.title}
              mode={mode}
              block={b}
              className="paper-entry-title"
            />
          </Linked>
          {entry.note && (
            <span className="paper-italic">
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
              className={cn("paper-aside", edit.dateClass)}
            >
              {entry.period}
            </button>
          ) : (
            <span className="paper-aside">{entry.period}</span>
          ))}
      </div>
      {(entry.subtitle || entry.place) && (
        <div className="paper-row">
          <span className="paper-subtitle">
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
                className={cn("paper-aside", edit.dateClass)}
              >
                {entry.place}
              </button>
            ) : (
              <span className="paper-aside">{entry.place}</span>
            ))}
        </div>
      )}
      {entry.tags && (
        <T
          field={entry.tags}
          mode={mode}
          block={b}
          as="div"
          className="paper-tags"
        />
      )}
      {entry.summary && (
        <T
          field={entry.summary}
          mode={mode}
          block={b}
          as="div"
          className="paper-summary"
        />
      )}
      {entry.bullets.length > 0 && (
        <div className="paper-bullets">
          {entry.bullets
            .filter((bullet) => edit || bullet.text.value.trim())
            .map((bullet) => (
              <div key={bullet.id} className="paper-bullet">
                <span className="paper-bullet-mark">•</span>
                <T
                  field={bullet.text}
                  mode={mode}
                  block={b}
                  as="span"
                  className="paper-bullet-text"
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
      className={sheet(paged, "paper-cv")}
      style={accentStyle(view.accent)}
      lang={view.lang}
    >
      <div className="paper-body">
        <Header header={view.header} mode={mode} />
        {view.sections.map((section) => {
          const block = `section:${section.id}`;
          const textBlock =
            section.id === "summary" ? "summary" : `${section.id}:text`;
          return (
            <section
              key={section.id}
              data-block={block}
              {...unit(mode, true)}
              className="paper-section"
            >
              <div
                data-editable={edit ? "" : undefined}
                className="paper-section-head"
              >
                {edit?.renderSectionBar?.(section.id, section.kind)}
                <T
                  field={section.title}
                  mode={mode}
                  block={block}
                  as="h2"
                  className="paper-section-title"
                />
              </div>
              {(section.kind === "summary" || section.kind === "text") && (
                <div
                  {...blockAttrs(mode, textBlock)}
                  {...unit(mode)}
                  className="paper-text-block"
                >
                  <T
                    field={section.text}
                    mode={mode}
                    block={textBlock}
                    as="div"
                    className="paper-preline"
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
                    {...blockAttrs(mode, line.block)}
                    {...unit(mode)}
                    data-editable={edit ? "" : undefined}
                    className="paper-skill"
                  >
                    {edit?.renderSkillBar?.(section.id, line.id)}
                    <span className="paper-skill-label">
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
      className={sheet(paged, "paper-letter")}
      style={accentStyle(view.accent)}
      lang={view.lang}
    >
      <div className="paper-body">
        <Header header={view.header} mode={mode} />
        <div className="paper-letter-meta">
          <div {...blockAttrs(mode, "recipient")} className="paper-recipient">
            <T
              field={plain("recipient", view.recipient)}
              mode={mode}
              block="recipient"
              as="div"
              className="paper-preline"
              placeholder={edit?.placeholders.recipient}
              multiline
            />
          </div>
          {edit?.onDateClick ? (
            <button
              type="button"
              className={cn("paper-place-date", edit.dateClass)}
              onClick={(e) => edit.onDateClick?.(e.currentTarget)}
            >
              {view.placeDate || edit.placeholders.placeDate}
            </button>
          ) : (
            <div className="paper-place-date">{view.placeDate}</div>
          )}
        </div>
        <p
          {...blockAttrs(mode, "subject")}
          {...unit(mode, true)}
          className="paper-subject"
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
          {...blockAttrs(mode, "greeting")}
          {...unit(mode, true)}
          className="paper-greeting"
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
              {...blockAttrs(mode, block)}
              {...unit(mode)}
              data-editable={edit ? "" : undefined}
              className="paper-paragraph"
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
        <div {...unit(mode)} className="paper-closing-group">
          <div {...blockAttrs(mode, "closing")}>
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
            className="paper-signature"
          />
        </div>
      </div>
    </div>
  );
}
