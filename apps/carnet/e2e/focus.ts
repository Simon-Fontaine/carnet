/**
 * Fields keep their size when focused or edited: nothing jumps when one
 * clicks into a field. Runs in the page (page.evaluate(focusCheck)): every
 * visible field of the open dialog, else of <main>, is focused (or opened, for
 * the click-to-edit texts) and must not move or resize, nor push what is
 * around it.
 */

export interface FocusReport {
  /** How many fields were tried. */
  count: number;
  findings: { field: string; moved: string[] }[];
}

export async function focusCheck(): Promise<FocusReport> {
  const frames = () =>
    new Promise((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(resolve)),
    );
  const visible = (el: HTMLElement) => {
    const r = el.getBoundingClientRect();
    return (
      r.width > 0 &&
      r.height > 0 &&
      getComputedStyle(el).visibility !== "hidden" &&
      !el.closest("[aria-hidden=true], [inert]")
    );
  };
  const scope =
    document.querySelector("dialog[open]") ??
    document.querySelector("main") ??
    document.body;
  const fields = [
    ...scope.querySelectorAll<HTMLElement>(
      'input:not([type=hidden]):not([type=checkbox]):not([type=radio]):not([type=file]):not([type=color]), select, textarea, [contenteditable]:not([contenteditable=false]), button.text-left[title^="Modifier"]',
    ),
  ].filter(visible);
  const name = (el: Element) =>
    (
      el.getAttribute("aria-label") ||
      el.getAttribute("placeholder") ||
      el.getAttribute("title") ||
      el.textContent ||
      el.tagName
    )
      .trim()
      .replace(/\s+/g, " ")
      .slice(0, 50);
  const box = (el: Element) => {
    const r = el.getBoundingClientRect();
    return { x: r.x, y: r.y, w: r.width, h: r.height };
  };
  type Box = ReturnType<typeof box>;
  const shift = (a: Box, b: Box) =>
    Math.max(
      Math.abs(a.w - b.w),
      Math.abs(a.h - b.h),
      Math.abs(a.x - b.x),
      Math.abs(a.y - b.y),
    );
  const size = (b: Box) =>
    `${b.w.toFixed(1)}×${b.h.toFixed(1)}@${b.x.toFixed(1)},${b.y.toFixed(1)}`;
  // What may move: the field, its ancestors (4 up) and the next siblings of each.
  const watched = (el: Element) => {
    const list: Element[] = [];
    let node: Element | null = el;
    for (let i = 0; i < 4 && node && node !== scope; i++) {
      list.push(node);
      let sibling = node.nextElementSibling;
      for (let j = 0; j < 3 && sibling; j++) {
        list.push(sibling);
        sibling = sibling.nextElementSibling;
      }
      node = node.parentElement;
    }
    return list;
  };

  const findings: FocusReport["findings"] = [];
  for (const field of fields) {
    if (!field.isConnected) continue;
    field.scrollIntoView({ block: "center" });
    await frames();
    const label = `${field.tagName.toLowerCase()} "${name(field)}"`;
    const nodes = watched(field);
    const before = nodes.map(box);
    const own = box(field);
    // A click-to-edit text becomes a field: compare the field to the text.
    const inline = field.tagName === "BUTTON";
    if (inline) field.click();
    else field.focus();
    await frames();
    await frames();
    const active = document.activeElement;
    const now = inline ? active : field;
    const moved: string[] = [];
    if (now && now !== document.body) {
      const after = box(now);
      if (shift(after, own) > 0.5)
        moved.push(`field ${size(own)} → ${size(after)}`);
    }
    nodes.forEach((node, i) => {
      if (i === 0 || !node.isConnected) return;
      const d = shift(box(node), before[i]);
      if (d > 0.5)
        moved.push(
          `${node.tagName.toLowerCase()}.${String(node.className).split(" ").slice(0, 3).join(".")} Δ${d.toFixed(1)}`,
        );
    });
    if (moved.length) findings.push({ field: label, moved: moved.slice(0, 4) });
    // Leave without saving, and close any panel the field opened.
    if (inline && active && active !== document.body) {
      active.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
      );
      await frames();
    }
    if (document.activeElement instanceof HTMLElement)
      document.activeElement.blur();
    await frames();
    for (const panel of document.querySelectorAll<HTMLElement>(
      "[popover]:popover-open",
    ))
      panel.hidePopover();
  }
  return { count: fields.length, findings };
}
