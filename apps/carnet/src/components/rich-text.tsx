/**
 * CSP-safe rich text for localized strings containing inline elements
 * (`<strong>...</strong>`, `<link>...</link>`, `<consent/>`, etc.).
 * Parses only known tag tokens into React nodes — never `dangerouslySetInnerHTML`.
 */
import { Fragment, type ReactNode } from "react";
import { type Params, type StringKey, t } from "~/i18n";

export type RichTag = ReactNode | ((children: ReactNode) => ReactNode);

function renderRich(text: string, tags: Record<string, RichTag>): ReactNode[] {
  const token = /<(\/?)([a-zA-Z0-9_-]+)\s*(\/?)>/g;
  const stack: { name: string | null; nodes: ReactNode[] }[] = [
    { name: null, nodes: [] },
  ];
  let cursor = 0;
  let key = 0;
  let match: RegExpExecArray | null = token.exec(text);

  while (match !== null) {
    if (match.index > cursor) {
      stack[stack.length - 1].nodes.push(text.slice(cursor, match.index));
    }
    const [, closing, name, selfClosing] = match;
    if (selfClosing) {
      const handler = tags[name];
      const rendered = typeof handler === "function" ? handler(null) : handler;
      if (rendered !== undefined) {
        stack[stack.length - 1].nodes.push(
          <Fragment key={key++}>{rendered}</Fragment>,
        );
      }
    } else if (!closing) {
      stack.push({ name, nodes: [] });
    } else if (stack.length > 1 && stack[stack.length - 1].name === name) {
      const frame = stack.pop();
      if (frame) {
        const handler = tags[name];
        const inner = frame.nodes.length === 1 ? frame.nodes[0] : frame.nodes;
        const rendered =
          typeof handler === "function"
            ? handler(inner)
            : (handler ?? frame.nodes);
        stack[stack.length - 1].nodes.push(
          <Fragment key={key++}>{rendered}</Fragment>,
        );
      }
    } else {
      // Unmatched closing tag: keep literal text rather than dropping content.
      stack[stack.length - 1].nodes.push(match[0]);
    }
    cursor = match.index + match[0].length;
    match = token.exec(text);
  }

  if (cursor < text.length) {
    stack[stack.length - 1].nodes.push(text.slice(cursor));
  }
  // Unwind any unclosed tags safely as plain text.
  while (stack.length > 1) {
    const frame = stack.pop();
    if (frame) stack[stack.length - 1].nodes.push(...frame.nodes);
  }
  return stack[0].nodes;
}

export function RichText({
  id,
  params,
  tags = {},
}: {
  id: StringKey;
  params?: Params;
  tags?: Record<string, RichTag>;
}) {
  return <>{renderRich(t(id, params), tags)}</>;
}
