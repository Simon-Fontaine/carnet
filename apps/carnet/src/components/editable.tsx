/**
 * Text edited in place on the page (contenteditable, plain text only).
 * React renders the first value once; after that the browser owns the text
 * while you type, and outside changes (undo, reset) are written back only
 * when the field is not being edited. The text is always set as text.
 *
 * French text shows its no-break spaces (before : ; ! ? and inside « ») as
 * printed, so its lines break where the PDF's do; read back, they are
 * ordinary spaces.
 */

import { cn } from "@carnet/core/cn";
import { frenchSpacing } from "@carnet/core/text";
import {
  type ElementType,
  type KeyboardEvent,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";

/**
 * Text that can be edited on the page: a tint on hover, an outline on focus,
 * the placeholder while empty. Outlines never change the layout.
 */
export const editableClass =
  "cursor-text rounded-[2px] outline outline-offset-[1pt] outline-transparent [transition:outline-color_150ms,background-color_150ms] hover:bg-mark/6 focus:bg-mark/4 focus:outline-mark/55 empty:before:text-doc-placeholder empty:before:italic empty:before:content-[attr(data-placeholder)]";

/** A text adapted for this document only (shown while editing, never printed). */
const adaptedClass =
  "underline decoration-mark/75 decoration-dotted decoration-[1.2px] underline-offset-[2.5pt]";

const registry = new Map<string, HTMLElement>();

/** Put the caret in a registered field, at `offset` characters or the end. */
export function focusField(key: string, offset: number | "end" = "end") {
  requestAnimationFrame(() => {
    const el = registry.get(key);
    if (!el) return;
    el.focus();
    placeCaret(el, offset);
  });
}

function placeCaret(el: HTMLElement, offset: number | "end") {
  const selection = window.getSelection();
  if (!selection) return;
  const range = document.createRange();
  let remaining = offset === "end" ? Number.POSITIVE_INFINITY : offset;
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  let node = walker.nextNode();
  let last: Node | null = null;
  while (node) {
    const length = node.textContent?.length ?? 0;
    if (remaining <= length) {
      range.setStart(node, remaining);
      range.collapse(true);
      selection.removeAllRanges();
      selection.addRange(range);
      return;
    }
    remaining -= length;
    last = node;
    node = walker.nextNode();
  }
  range.selectNodeContents(last ?? el);
  range.collapse(false);
  selection.removeAllRanges();
  selection.addRange(range);
}

function caretOffset(el: HTMLElement) {
  const selection = window.getSelection();
  if (!selection?.rangeCount) return 0;
  const range = selection.getRangeAt(0);
  const before = document.createRange();
  before.selectNodeContents(el);
  before.setEnd(range.startContainer, range.startOffset);
  return before.toString().length;
}

function readText(el: HTMLElement, multiline: boolean) {
  const text = el.innerText.replace(/\u00a0/g, " ");
  return multiline ? text.replace(/\n+$/, "") : text.replace(/\s*\n\s*/g, " ");
}

export function Editable({
  value,
  onChange,
  as: Tag = "span",
  className,
  placeholder,
  multiline = false,
  lang,
  fieldKey,
  readOnly,
  adapted,
  onEnter,
  onBackspaceAtStart,
  onFocus,
  onBlur,
}: {
  value: string;
  onChange: (value: string) => void;
  as?: ElementType;
  className?: string;
  placeholder?: string;
  multiline?: boolean;
  lang?: string;
  /** Registers the field so the editor can move the caret into it. */
  fieldKey?: string;
  readOnly?: boolean;
  adapted?: boolean;
  /** Enter splits: receives the text before and after the caret. */
  onEnter?: (before: string, after: string) => void;
  /** Backspace with the caret at the very start. */
  onBackspaceAtStart?: (text: string) => void;
  onFocus?: (el: HTMLElement) => void;
  onBlur?: () => void;
}) {
  const ref = useRef<HTMLElement>(null);
  const shown = lang === "fr" ? frenchSpacing(value) : value;
  const initial = useRef(shown);
  const [editing, setEditing] = useState(false);

  // Also once editing ends, so the text typed shows as it prints. Not while
  // the window is away: the field keeps its focus, and its caret.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || editing || document.activeElement === el) return;
    if (el.textContent !== shown) el.textContent = shown;
  }, [shown, editing]);

  useEffect(() => {
    const el = ref.current;
    if (!fieldKey || !el) return;
    registry.set(fieldKey, el);
    return () => {
      if (registry.get(fieldKey) === el) registry.delete(fieldKey);
    };
  }, [fieldKey]);

  if (readOnly)
    return (
      <Tag className={className} lang={lang}>
        {shown}
      </Tag>
    );

  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    const el = ref.current;
    if (!el) return;
    if (event.key === "Enter" && !event.shiftKey) {
      if (onEnter) {
        event.preventDefault();
        const text = readText(el, multiline);
        const at = caretOffset(el);
        onEnter(text.slice(0, at), text.slice(at));
      } else if (!multiline) {
        event.preventDefault();
        el.blur();
      }
    } else if (event.key === "Enter" && event.shiftKey && !multiline) {
      event.preventDefault();
    } else if (event.key === "Backspace" && onBackspaceAtStart) {
      const selection = window.getSelection();
      if (selection?.isCollapsed && caretOffset(el) === 0) {
        event.preventDefault();
        onBackspaceAtStart(readText(el, multiline));
      }
    } else if (event.key === "Escape") {
      el.blur();
    }
  };

  return (
    <Tag
      ref={ref}
      className={cn(editableClass, adapted && adaptedClass, className)}
      contentEditable="plaintext-only"
      suppressContentEditableWarning
      spellCheck
      lang={lang}
      role="textbox"
      aria-multiline={multiline}
      tabIndex={0}
      data-placeholder={placeholder}
      onInput={() => {
        const el = ref.current;
        if (el) onChange(readText(el, multiline));
      }}
      onKeyDown={onKeyDown}
      onFocus={() => {
        setEditing(true);
        if (ref.current) onFocus?.(ref.current);
      }}
      onBlur={() => {
        setEditing(false);
        onBlur?.();
      }}
    >
      {initial.current}
    </Tag>
  );
}
