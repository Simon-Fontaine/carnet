/**
 * The document being edited: undo and redo for the whole session, saved in
 * the browser 400 ms after the last change, and at once when leaving the
 * page or hiding the tab.
 */
import {
  type RefObject,
  useCallback,
  useEffect,
  useReducer,
  useRef,
} from "react";
import { saveDoc } from "~/lib/actions";
import { deepEqual } from "~/lib/rebase";
import { useStore } from "~/lib/store";
import type { Doc } from "~/lib/types";

interface History {
  past: Doc[];
  present: Doc;
  future: Doc[];
}

/** The same text and layout: the rest is the store's (followed below). */
function sameContent(a: Doc, b: Doc) {
  const own = (doc: Doc) => ({
    ...doc,
    title: "",
    applicationId: null,
    sentAt: "",
    frozen: null,
    updatedAt: "",
  });
  return deepEqual(own(a), own(b));
}

export function useDocument(
  initial: Doc,
  readOnly: boolean,
  lockedRef?: RefObject<boolean>,
) {
  const [, render] = useReducer((n: number) => n + 1, 0);
  const history = useRef<History>({ past: [], present: initial, future: [] });
  const last = useRef<{ key?: string; at: number }>({ at: 0 });
  const saved = useRef(initial);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  /** Write the document to the store now (a no-op when nothing changed). */
  const save = useCallback(() => {
    clearTimeout(timer.current);
    const doc = history.current.present;
    if (doc === saved.current) return;
    saved.current = doc;
    saveDoc(doc);
  }, []);

  const schedule = useCallback(() => {
    clearTimeout(timer.current);
    timer.current = setTimeout(save, 400);
  }, [save]);

  /** Change the document. Changes with the same `coalesce` key within 1.5 s form one undo step. */
  const update = useCallback(
    (change: (doc: Doc) => Doc, coalesce?: string) => {
      if (readOnly) return;
      const h = history.current;
      const next = change(h.present);
      if (next === h.present) return;
      const now = Date.now();
      const merge =
        coalesce !== undefined &&
        last.current.key === coalesce &&
        now - last.current.at < 1500;
      last.current = { key: coalesce, at: now };
      history.current = merge
        ? { ...h, present: next, future: [] }
        : {
            past: [...h.past.slice(-200), h.present],
            present: next,
            future: [],
          };
      render();
      schedule();
    },
    [readOnly, schedule],
  );

  const step = useCallback(
    (direction: "undo" | "redo") => {
      const h = history.current;
      const source = direction === "undo" ? h.past : h.future;
      if (!source.length) return;
      // Leave the field being edited, so every field shows the restored text.
      (document.activeElement as HTMLElement | null)?.blur?.();
      history.current =
        direction === "undo"
          ? {
              past: h.past.slice(0, -1),
              present: h.past[h.past.length - 1],
              future: [h.present, ...h.future],
            }
          : {
              past: [...h.past, h.present],
              present: h.future[0],
              future: h.future.slice(1),
            };
      last.current = { at: 0 };
      render();
      schedule();
    },
    [schedule],
  );

  // The name, application and frozen state can change elsewhere (renameDoc,
  // linkDoc, markSent in another tab): every step of the history follows.
  const stored = useStore().documents.find((d) => d.id === initial.id);
  const title = stored?.title;
  const applicationId = stored?.applicationId;
  const sentAt = stored?.sentAt;
  const frozen = stored?.frozen;
  useEffect(() => {
    if (
      title === undefined ||
      applicationId === undefined ||
      sentAt === undefined ||
      frozen === undefined
    )
      return;
    const h = history.current;
    if (
      h.present.title === title &&
      h.present.applicationId === applicationId &&
      h.present.sentAt === sentAt &&
      h.present.frozen === frozen
    )
      return;
    const follow = (doc: Doc): Doc => ({
      ...doc,
      title,
      applicationId,
      sentAt,
      frozen,
    });
    const present = follow(h.present);
    if (saved.current === h.present) saved.current = present;
    history.current = {
      past: h.past.map(follow),
      present,
      future: h.future.map(follow),
    };
    render();
  }, [title, applicationId, sentAt, frozen]);

  // The text can change in another tab too (its editor, its assistant). With
  // nothing left to save here, the editor takes that version and undo starts
  // over from it: an older step would silently take the other change back.
  // Changes typed here and not saved yet are the later ones: they stay.
  useEffect(() => {
    if (!stored || sameContent(stored, saved.current)) return;
    if (history.current.present !== saved.current) return;
    // A text being edited shows outside changes once left (editable.tsx).
    const active = document.activeElement;
    if (active instanceof HTMLElement && active.isContentEditable)
      active.blur();
    saved.current = stored;
    history.current = { past: [], present: stored, future: [] };
    last.current = { at: 0 };
    render();
  }, [stored]);

  // Leaving the editor, closing or hiding the tab: save what is pending.
  useEffect(() => {
    const hidden = () => {
      if (document.visibilityState === "hidden") save();
    };
    window.addEventListener("pagehide", save);
    document.addEventListener("visibilitychange", hidden);
    return () => {
      window.removeEventListener("pagehide", save);
      document.removeEventListener("visibilitychange", hidden);
      save();
    };
  }, [save]);

  // Ctrl+Z, and Ctrl+Y or Ctrl+Shift+Z (⌘ on a Mac), outside the texts being
  // typed in (disabled while reviewing AI proposals).
  useEffect(() => {
    if (readOnly) return;
    const onKey = (event: KeyboardEvent) => {
      if (lockedRef?.current) return;
      if (!(event.ctrlKey || event.metaKey) || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (target?.closest("input, textarea, select")) return;
      const key = event.key.toLowerCase();
      if (key === "z" && !event.shiftKey) {
        event.preventDefault();
        step("undo");
      } else if (key === "y" || (key === "z" && event.shiftKey)) {
        event.preventDefault();
        step("redo");
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [readOnly, lockedRef, step]);

  return {
    doc: history.current.present,
    update,
    undo: () => step("undo"),
    redo: () => step("redo"),
    canUndo: history.current.past.length > 0,
    canRedo: history.current.future.length > 0,
    save,
  };
}
