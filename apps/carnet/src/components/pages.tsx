/**
 * A CV or a letter on its A4 sheets, as it prints. The page (`paged`) is laid
 * out at real size and scaled with a transform, so its lines break exactly
 * as Chrome prints them; lib/paginate.ts places the page breaks, and the
 * sheets are drawn behind, with "Page 1 / 2" under each when there are
 * several. Printed, only the page itself remains, one sheet per page.
 */
import { type CSSProperties, type ReactNode, useRef } from "react";
import { A4_H, A4_W, type Pagination, usePagination } from "~/lib/paginate";

/** Screen px between two sheets, room for the page number. */
const GAP = 32;

export function Pages({
  children,
  version,
  scale = 1,
  onPaginate,
}: {
  /** The page: CvPaper or LetterPaper, `paged`. */
  children: ReactNode;
  /** Changes whenever the content may have changed size. */
  version: string;
  scale?: number;
  onPaginate?: (pagination: Pagination) => void;
}) {
  const flow = useRef<HTMLDivElement>(null);
  const gap = GAP / scale;
  const { pages } = usePagination(flow, version, gap, { onPaginate });
  const sheet = A4_H * scale;
  const numbered = pages > 1;
  const height = pages * sheet + (pages - 1) * GAP + (numbered ? GAP : 0);

  return (
    <div
      className="relative h-(--sheets) print:h-auto"
      style={
        { width: A4_W * scale, "--sheets": `${height}px` } as CSSProperties
      }
    >
      <div
        ref={flow}
        className="absolute top-0 left-0 origin-top-left print:static print:transform-none"
        style={
          {
            width: A4_W,
            transform: scale === 1 ? undefined : `scale(${scale})`,
            "--paper-scale": scale,
          } as CSSProperties
        }
      >
        {Array.from({ length: pages }, (_, page) => (
          <div
            // biome-ignore lint/suspicious/noArrayIndexKey: the sheets are numbered
            key={page}
            aria-hidden="true"
            className="absolute left-0 w-full bg-paper shadow-paper print:hidden"
            style={{ top: page * (A4_H + gap), height: A4_H }}
          />
        ))}
        {children}
      </div>
      {numbered &&
        Array.from({ length: pages }, (_, page) => (
          <div
            // biome-ignore lint/suspicious/noArrayIndexKey: the sheets are numbered
            key={page}
            aria-hidden="true"
            className="absolute inset-x-0 flex items-center justify-center text-xs text-ink-3 tabular-nums print:hidden"
            style={{ top: (page + 1) * sheet + page * GAP, height: GAP }}
          >
            Page {page + 1} / {pages}
          </div>
        ))}
    </div>
  );
}
