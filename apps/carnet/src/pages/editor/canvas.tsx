/**
 * The document on its desk: its A4 sheets (components/pages.tsx) scaled to
 * the width of the desk, the editor's controls under them, and a warning when
 * a block is too long for any page.
 */

import { type ReactNode, type RefObject, useEffect, useState } from "react";
import { Icon } from "~/components/icons";
import { Pages } from "~/components/pages";
import { t } from "~/i18n";
import { A4_W, type Pagination } from "~/lib/paginate";

export function Canvas({
  children,
  version,
  onPaginate,
  containerRef,
  overlay,
  afterSheet,
}: {
  children: ReactNode;
  /** Changes whenever the content may have changed size. */
  version: string;
  onPaginate: (pagination: Pagination) => void;
  containerRef: RefObject<HTMLDivElement | null>;
  overlay?: ReactNode;
  /** Editor-only controls shown cleanly under the A4 sheets (never printed). */
  afterSheet?: ReactNode;
}) {
  const [scale, setScale] = useState(1);
  // Space around the page: less on a phone.
  const [gutter, setGutter] = useState(48);
  const [over, setOver] = useState(false);

  // Fit the page to the width of the desk.
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const resize = () => {
      const side = container.clientWidth < 640 ? 12 : 48;
      setGutter(side);
      setScale(
        Math.min(1.2, Math.max(0.3, (container.clientWidth - 2 * side) / A4_W)),
      );
    };
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(container);
    return () => observer.disconnect();
  }, [containerRef]);

  const paginated = (next: Pagination) => {
    setOver(next.over);
    onPaginate(next);
  };

  return (
    <div
      ref={containerRef}
      className="scrollbar-thin scrollbar-thumb-line-strong relative min-w-0 flex-1 overflow-auto bg-desk"
    >
      <div
        className="mx-auto pt-6 pb-16 sm:pt-10"
        style={{ width: A4_W * scale + 2 * gutter, paddingInline: gutter }}
      >
        <Pages version={version} scale={scale} onPaginate={paginated}>
          {children}
        </Pages>
        {afterSheet && <div className="mt-4">{afterSheet}</div>}
        {over && (
          <p className="mt-4 flex items-center justify-center gap-2 text-center font-medium text-red text-sm text-balance">
            <Icon name="warning" size="sm" className="shrink-0" />
            {t(
              "Un bloc est plus long qu'une page : raccourcissez-le, sinon il sera coupé.",
              "A block is longer than a page: shorten it, or it will be cut.",
            )}
          </p>
        )}
      </div>
      {overlay}
    </div>
  );
}
