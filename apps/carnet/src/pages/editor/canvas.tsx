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
import styles from "./editor.module.css";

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
    <div ref={containerRef} className={styles.canvas}>
      <div
        className={styles.canvasInner}
        style={{ width: A4_W * scale + 2 * gutter, paddingInline: gutter }}
      >
        <Pages version={version} scale={scale} onPaginate={paginated}>
          {children}
        </Pages>
        {afterSheet && <div className={styles.afterSheet}>{afterSheet}</div>}
        {over && (
          <p className={styles.overflowWarn}>
            <Icon name="warning" size="sm" className={styles.shrink0} />
            {t("editor.aBlockIsLongerThan")}
          </p>
        )}
      </div>
      {overlay}
    </div>
  );
}
