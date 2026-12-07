/** A document's first page, scaled down: the real page, not an icon. */
import { CvPaper, LetterPaper } from "@carnet/core/paper";
import { useEffect, useRef, useState } from "react";
import { cvView, docProfile, letterView } from "~/lib/docs";
import { A4_W, usePagination } from "~/lib/paginate";
import { usePhotoUrl } from "~/lib/photos";
import type { Doc, Store } from "~/lib/types";

export function DocThumb({
  doc,
  store,
  width = 84,
  fluid = false,
}: {
  doc: Doc;
  store: Pick<Store, "profile" | "photoSha" | "snapshots" | "settings">;
  width?: number;
  /** Fit the parent's width (e.g. responsive document cards). */
  fluid?: boolean;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [measured, setMeasured] = useState(width);
  useEffect(() => {
    if (!fluid || !box.current) return;
    const el = box.current;
    const update = () => {
      if (el.clientWidth > 0) setMeasured(el.clientWidth);
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, [fluid]);

  usePhotoUrl(docProfile(doc, store).photoSha);
  const activeWidth = fluid ? measured : width;
  const scale = activeWidth / A4_W;
  const cv = doc.kind === "cv" ? cvView(doc, store) : null;
  const letter = doc.kind === "letter" ? letterView(doc, store) : null;
  // The first page as it prints: what follows its first break is pushed out.
  const page = useRef<HTMLDivElement>(null);
  usePagination(page, JSON.stringify(cv ?? letter), 0, { max: 1 });
  return (
    <div
      ref={box}
      aria-hidden="true"
      className="relative shrink-0 overflow-hidden rounded-[3px] bg-paper shadow-[0_0_0_1px_var(--line),0_2px_6px_-2px_rgb(var(--shadow-rgb)/0.15)]"
      style={
        fluid
          ? { width: "100%", aspectRatio: "210 / 297" }
          : { width, height: (width * 297) / 210 }
      }
    >
      <div
        ref={page}
        className="pointer-events-none select-none"
        style={{ transform: `scale(${scale})`, transformOrigin: "top left" }}
      >
        {cv ? (
          <CvPaper view={cv} links={false} paged />
        ) : (
          letter && <LetterPaper view={letter} links={false} paged />
        )}
      </div>
    </div>
  );
}
