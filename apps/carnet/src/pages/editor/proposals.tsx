/**
 * The assistant's proposed changes: shown on the page in blue until each is
 * accepted or refused, beside it, in the bar above the page or in the
 * assistant's panel.
 */
import { type RefObject, useLayoutEffect, useState } from "react";
import type { Decision } from "~/ai/chat";
import { accept, type Proposal, preview, type Source } from "~/ai/edits";
import { Icon } from "~/components/icons";
import { toast } from "~/components/overlays";
import { Button } from "~/components/ui";
import { t } from "~/i18n";
import type { Doc } from "~/lib/types";

/** `apply` takes the document with the accepted changes. */
export function useProposals(
  doc: Doc,
  source: Source,
  apply: (next: Doc) => void,
) {
  const [proposals, setProposals] = useState<Proposal[]>([]);
  const [decisions, setDecisions] = useState<Record<string, Decision>>({});
  const reviewing = proposals.length > 0;

  const decide = (entries: [string, Decision][]) =>
    setDecisions((all) => ({ ...all, ...Object.fromEntries(entries) }));
  const acceptOne = (id: string) => {
    const proposal = proposals.find((p) => p.id === id);
    if (!proposal) return;
    const next = accept(doc, proposal, source);
    setProposals((all) => all.filter((p) => p.id !== id));
    decide([[id, next ? "accepted" : "stale"]]);
    if (!next) {
      toast(
        t(
          "Cette modification ne s'applique plus au document.",
          "This change no longer fits the document.",
        ),
        { tone: "error" },
      );
      return;
    }
    apply(next);
  };
  const rejectOne = (id: string) => {
    setProposals((all) => all.filter((p) => p.id !== id));
    decide([[id, "refused"]]);
  };
  const acceptAll = () => {
    let next: Doc = doc;
    const outcome: [string, Decision][] = [];
    for (const p of proposals) {
      const applied = accept(next, p, source);
      if (applied) next = applied;
      outcome.push([p.id, applied ? "accepted" : "stale"]);
    }
    setProposals([]);
    decide(outcome);
    apply(next);
    const skipped = outcome.filter(([, d]) => d === "stale").length;
    if (skipped)
      toast(
        t(
          `${skipped} modification${skipped > 1 ? "s ne s'appliquaient" : " ne s'appliquait"} plus.`,
          `${skipped} change${skipped > 1 ? "s" : ""} no longer applied.`,
        ),
        { tone: "error" },
      );
  };
  const rejectAll = () => {
    decide(proposals.map((p) => [p.id, "refused"]));
    setProposals([]);
  };

  return {
    proposals,
    setProposals,
    decisions,
    acceptOne,
    rejectOne,
    acceptAll,
    rejectAll,
    reviewing,
    /** The document as the page shows it: with the changes while reviewing. */
    shown: reviewing ? preview(doc, proposals, source) : doc,
    /** The blocks a change touches, marked on the page. */
    marks: new Set(
      proposals.map((p) => p.block).filter((b): b is string => Boolean(b)),
    ),
  };
}

/** Above the page while reviewing: how many changes, and all at once. */
export function ReviewBar({
  count,
  onAcceptAll,
  onRejectAll,
}: {
  count: number;
  onAcceptAll: () => void;
  onRejectAll: () => void;
}) {
  return (
    <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-2 border-b border-proposal/30 bg-proposal/8 px-4 py-2 text-ink">
      <Icon name="sparkles" size="sm" className="text-proposal" />
      {t(
        `${count} modification${count > 1 ? "s" : ""} proposée${count > 1 ? "s" : ""}, en bleu sur la page.`,
        `${count} proposed change${count > 1 ? "s" : ""}, in blue on the page.`,
      )}
      <Button size="sm" variant="primary" icon="check" onClick={onAcceptAll}>
        {t("Tout accepter", "Accept all")}
      </Button>
      <Button size="sm" variant="ghost" onClick={onRejectAll}>
        {t("Tout refuser", "Refuse all")}
      </Button>
    </div>
  );
}

/** Accepter / Refuser beside each change on the page, in the left margin. */
export function ProposalControls({
  proposals,
  container,
  version,
  onAccept,
  onReject,
}: {
  proposals: Proposal[];
  container: RefObject<HTMLDivElement | null>;
  version: string;
  onAccept: (id: string) => void;
  onReject: (id: string) => void;
}) {
  const [places, setPlaces] = useState<
    { id: string; top: number; left: number; label: string }[]
  >([]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: placed again whenever the page changes
  useLayoutEffect(() => {
    const box = container.current;
    if (!box) return;
    const place = () => {
      const outer = box.getBoundingClientRect();
      const used = new Map<string, number>();
      const next: typeof places = [];
      for (const p of proposals) {
        if (!p.block) continue;
        const el = box.querySelector<HTMLElement>(
          `.paper [data-block="${CSS.escape(p.block)}"]`,
        );
        const paper = el?.closest(".paper")?.getBoundingClientRect();
        if (!el || !paper) continue;
        const rect = el.getBoundingClientRect();
        const count = used.get(p.block) ?? 0;
        used.set(p.block, count + 1);
        next.push({
          id: p.id,
          label: p.label,
          top: rect.top - outer.top + box.scrollTop + count * 34,
          left: paper.left - outer.left + box.scrollLeft - 40,
        });
      }
      setPlaces(next);
    };
    place();
    const observer = new ResizeObserver(place);
    observer.observe(box);
    return () => observer.disconnect();
  }, [proposals, version, container]);
  return (
    <>
      {places.map((p) => (
        <div
          key={p.id}
          className="absolute z-20 flex animate-pop flex-col gap-0.5 rounded-md border border-proposal/40 bg-surface p-0.5 shadow-md"
          style={{ top: p.top, left: Math.max(4, p.left) }}
        >
          <button
            type="button"
            onClick={() => onAccept(p.id)}
            title={t(`Accepter : ${p.label}`, `Accept: ${p.label}`)}
            aria-label={t(`Accepter : ${p.label}`, `Accept: ${p.label}`)}
            className="flex size-7 items-center justify-center rounded-xs text-green transition-colors hover:bg-green-soft"
          >
            <Icon name="check" size="sm" />
          </button>
          <button
            type="button"
            onClick={() => onReject(p.id)}
            title={t(`Refuser : ${p.label}`, `Refuse: ${p.label}`)}
            aria-label={t(`Refuser : ${p.label}`, `Refuse: ${p.label}`)}
            className="flex size-7 items-center justify-center rounded-xs text-red transition-colors hover:bg-red-soft"
          >
            <Icon name="x" size="sm" />
          </button>
        </div>
      ))}
    </>
  );
}
