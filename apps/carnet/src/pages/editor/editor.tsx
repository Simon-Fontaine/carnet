/**
 * The CV and letter editor: a full-size A4 page edited in place, with quiet
 * controls on the page (block-bars.tsx, text-toolbar.tsx), popovers for the
 * details, an "Add" bar under the sheet, and a panel on either side: the
 * content on the left, the assistant on the right (its changes are shown by
 * proposals.tsx). The bar above is editor-header.tsx.
 */
import {
  availableIds,
  bulletKey,
  type CvView,
  cvEdit,
  type Field,
  includedEntries,
  isLocal,
  normalizeSections,
  SUMMARY,
} from "@carnet/core/cv";
import { labelsFor } from "@carnet/core/labels";
import {
  CvPaper,
  type EditableText,
  LetterPaper,
  type PageEditing,
} from "@carnet/core/paper";
import {
  type CSSProperties,
  lazy,
  Suspense,
  useEffect,
  useRef,
  useState,
} from "react";
import { Editable, editableClass, focusField } from "~/components/editable";
import { Icon } from "~/components/icons";
import { attempt, toast } from "~/components/overlays";
import { ResizeHandle } from "~/components/resize-handle";
import { Button, Segmented, Spinner } from "~/components/ui";
import { t, tPlural } from "~/i18n";
import { createCv, createLetter } from "~/lib/actions";
import { cvView, docProfile, letterView } from "~/lib/docs";
import { subjectFor } from "~/lib/letter";
import { onePage, type Pagination, same } from "~/lib/paginate";
import { useResizablePanel } from "~/lib/panel";
import { usePhotoUrl } from "~/lib/photos";
import { readPref, writePref } from "~/lib/prefs";
import { newId, useStore } from "~/lib/store";
import type { CvDoc, Doc, Lang, LetterDoc } from "~/lib/types";
import { navigate } from "~/router";
import { AddContentDialog } from "./add-content";
import { blockBars } from "./block-bars";
import { Canvas } from "./canvas";
import { ContentDrawer } from "./content-drawer";
import { DatePopover } from "./date-popover";
import styles from "./editor.module.css";
import { EditorHeader, SentBanner } from "./editor-header";
import { EntryDetailsPopover } from "./entry-details";
import { LetterPanel } from "./letter-panel";
import { OfferPanel } from "./offer-panel";
import { ProposalControls, ReviewBar, useProposals } from "./proposals";
import { type Focus, hasTextToolbar, TextToolbar } from "./text-toolbar";
import { useDocument } from "./use-document";

const Assistant = lazy(() => import("~/ai/assistant"));

export interface ReusableParagraph {
  text: string;
  from: string;
  lang: Lang;
}

/** A side panel, open or closed as it was last left on wide screens (sent copies and phones start closed). */
function usePanel(key: string, startClosed: boolean) {
  const [open, setOpen] = useState(
    () =>
      !startClosed &&
      (typeof window === "undefined" || window.innerWidth >= 1024) &&
      readPref(key) === "open",
  );
  const keep = (next: boolean) => {
    setOpen(next);
    if (typeof window === "undefined" || window.innerWidth >= 1024)
      writePref(key, next ? "open" : "closed");
  };
  return [open, keep] as const;
}

export function Editor({ initial }: { initial: Doc }) {
  const store = useStore();
  const storedDoc = store.documents.find((d) => d.id === initial.id);
  const readOnly = Boolean(storedDoc?.sentAt ?? initial.sentAt);
  // Lock Ctrl+Z while proposals are under review (wired via ref below).
  const reviewingRef = useRef(false);
  const { doc, update, undo, redo, canUndo, canRedo, save } = useDocument(
    initial,
    readOnly,
    reviewingRef,
  );
  const source = {
    profile: store.profile,
    photoSha: store.photoSha,
    snapshots: store.snapshots,
    settings: store.settings,
  };
  const { profile, photoSha } = docProfile(doc, store);
  usePhotoUrl(photoSha);
  const application =
    store.applications.find((a) => a.id === doc.applicationId) ?? null;
  const lang = doc.lang;

  const [highlight, setHighlight] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [focus, setFocus] = useState<Focus | null>(null);
  const [pagination, setPagination] = useState<Pagination>(onePage);
  const [leftOpen, keepLeft] = usePanel("carnet-editor-left", readOnly);
  const [leftTab, setLeftTab] = useState<"content" | "offer">("content");
  const [assistantOpen, keepAssistant] = usePanel(
    "carnet-editor-assistant",
    readOnly,
  );
  const activeLeftTab: "content" | "offer" =
    application && (readOnly || leftTab === "offer") ? "offer" : "content";
  const showLeftDrawer = leftOpen && (activeLeftTab === "offer" || !readOnly);
  const [dateAnchor, setDateAnchor] = useState<HTMLElement | null>(null);
  const [entryDetails, setEntryDetails] = useState<{
    sectionId: string;
    entryId: string;
    anchor: HTMLElement;
  } | null>(null);
  const [adding, setAdding] = useState<{
    open: boolean;
    sectionId?: string | null;
  }>({ open: false });
  const container = useRef<HTMLDivElement>(null);
  // The page count before accepting proposals: a change is announced.
  const announce = useRef<number | null>(null);

  // Below lg (1024px) both panels overlay the canvas, so keep at most one open.
  const setLeftOpen = (next: boolean) => {
    keepLeft(next);
    if (next && window.innerWidth < 1024 && assistantOpen) keepAssistant(false);
  };
  const setAssistantOpen = (next: boolean) => {
    keepAssistant(next);
    if (next && window.innerWidth < 1024 && leftOpen) keepLeft(false);
  };

  const leftPanel = useResizablePanel({
    key: "carnet-panel-editor-left-w",
    defaultWidth: 320,
    min: 240,
    max: 520,
    maxViewportRatio: 0.42,
    collapseThreshold: 150,
    onExternalCollapse: () => setLeftOpen(false),
  });
  const assistantPanel = useResizablePanel({
    key: "carnet-panel-assistant-w",
    defaultWidth: 384,
    min: 300,
    max: 640,
    maxViewportRatio: 0.5,
    collapseThreshold: 180,
    onExternalCollapse: () => setAssistantOpen(false),
  });

  useEffect(() => {
    document.title = `${doc.title} · Carnet`;
  }, [doc.title]);

  // Ctrl/Cmd+P prints the clean document directly instead of the editor chrome.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (reviewingRef.current) return;
      if (!(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey)
        return;
      if (event.key.toLowerCase() !== "p") return;
      event.preventDefault();
      save();
      navigate(`/print/${doc.id}?auto=1`);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [doc.id, save]);

  // Sibling CV / Letter for the same linked application (prefer drafts, newest first).
  const pickSibling = (kind: "cv" | "letter"): Doc | null => {
    if (!doc.applicationId) return null;
    if (doc.kind === kind) return doc;
    return (
      store.documents
        .filter((d) => d.applicationId === doc.applicationId && d.kind === kind)
        .sort(
          (a, b) =>
            Number(Boolean(a.sentAt)) - Number(Boolean(b.sentAt)) ||
            b.updatedAt.localeCompare(a.updatedAt),
        )[0] ?? null
    );
  };
  const siblings = {
    cv: pickSibling("cv"),
    letter: pickSibling("letter"),
  };
  const switchDoc = (id: string) => {
    save();
    navigate(`/editor/${id}`);
  };
  const createCounterpart = (kind: "cv" | "letter") => {
    if (!doc.applicationId) return;
    save();
    attempt(() => {
      if (kind === "letter") {
        navigate(
          `/editor/${createLetter({ applicationId: doc.applicationId, lang })}`,
        );
        return;
      }
      const template = store.documents
        .filter((d) => d.kind === "cv")
        .sort(
          (a, b) =>
            Number(Boolean(a.applicationId)) -
              Number(Boolean(b.applicationId)) ||
            b.updatedAt.localeCompare(a.updatedAt),
        )[0];
      navigate(
        `/editor/${createCv({
          applicationId: doc.applicationId,
          fromId: template?.id,
          lang,
        })}`,
      );
    });
  };

  const updateCv = (change: (d: CvDoc) => CvDoc, coalesce?: string) =>
    update((d) => (d.kind === "cv" ? change(d) : d), coalesce);
  const updateLetter = (
    change: (d: LetterDoc) => LetterDoc,
    coalesce?: string,
  ) => update((d) => (d.kind === "letter" ? change(d) : d), coalesce);

  // What the page shows: the document, or its preview with the proposals.
  const {
    proposals,
    setProposals,
    decisions,
    acceptOne,
    rejectOne,
    acceptAll,
    rejectAll,
    reviewing,
    shown,
    marks,
  } = useProposals(doc, source, (next) => {
    announce.current = pagination.pages;
    update(() => next);
  });
  reviewingRef.current = reviewing;
  const view =
    shown.kind === "cv" ? cvView(shown, store) : letterView(shown, store);
  const version = JSON.stringify(view);

  const onPaginate = (next: Pagination) => {
    setPagination((current) => (same(current, next) ? current : next));
    const before = announce.current;
    if (before === null || document.fonts.status !== "loaded") return;
    announce.current = null;
    if (next.pages !== before) toast(tPlural("editor.fitsOnPages", next.pages));
  };

  const onText = (field: Field, value: string) => {
    if (doc.kind === "cv") {
      const local = /:b:x-/.test(field.key);
      updateCv(
        (d) => cvEdit.setText(d, field.key, lang, value, field.base, local),
        field.key,
      );
      return;
    }
    const key = field.key;
    if (key.startsWith("p:")) {
      const id = key.slice(2);
      updateLetter(
        (d) => ({
          ...d,
          paragraphs: d.paragraphs.map((p) =>
            p.id === id ? { ...p, text: value } : p,
          ),
        }),
        key,
      );
    } else if (key === "headline")
      updateLetter(
        (d) => ({ ...d, headline: { ...d.headline, [lang]: value } }),
        key,
      );
    else updateLetter((d) => ({ ...d, [key]: value }), key);
  };

  const renderText = (props: EditableText) => (
    <Editable
      key={props.field.key}
      as={props.as}
      className={props.className}
      value={props.field.value}
      adapted={props.field.adapted}
      fieldKey={props.field.key}
      placeholder={props.placeholder}
      multiline={props.multiline}
      lang={lang}
      onEnter={props.onEnter}
      onBackspaceAtStart={props.onBackspaceAtStart}
      onChange={(value) => onText(props.field, value)}
      onFocus={(el) => {
        setSelected(props.block);
        setFocus({ field: props.field, block: props.block, el });
      }}
      onBlur={() =>
        setTimeout(
          () =>
            setFocus((f) => (f && document.activeElement === f.el ? f : null)),
          150,
        )
      }
    />
  );

  const hiddenCount = (() => {
    if (doc.kind !== "cv") return 0;
    let total = 0;
    for (const s of normalizeSections(doc.sections, profile)) {
      if (!s.on) {
        total++;
        continue;
      }
      if (s.id === SUMMARY) continue;
      const pSec = profile.sections.find((x) => x.id === s.id);
      if (!pSec || pSec.kind === "text") continue;
      const used = new Set(includedEntries(s, profile).map((e) => e.id));
      for (const id of availableIds(pSec)) if (!used.has(id)) total++;
    }
    return total;
  })();

  const toolbarActive =
    !readOnly &&
    !reviewing &&
    doc.kind === "cv" &&
    hasTextToolbar(focus, view as CvView, doc);

  const editing: PageEditing | undefined =
    readOnly || reviewing
      ? undefined
      : {
          lang,
          renderText,
          placeholders: {
            headline: t("profile.headline"),
            newBullet: t("editor.newPointThisCvOnly"),
            recipient: t("editor.recipient"),
            placeDate: t("editor.placeDate"),
            subject: t("editor.subjectOfTheLetter"),
            greeting: labelsFor(lang).greeting,
            paragraph: t("editor.writeHere"),
            closing: labelsFor(lang).closing,
          },
          onBulletEnter: (block, bulletId, before, after) => {
            const [sid, entryId] = block.split(":");
            const id = `x-${newId()}`;
            updateCv((d) => {
              let next = d;
              if (after) {
                const key = bulletKey(sid, entryId, bulletId);
                next = cvEdit.setText(
                  next,
                  key,
                  lang,
                  before,
                  "\u0000",
                  isLocal(bulletId),
                );
              }
              return cvEdit.addBullet(
                next,
                profile,
                sid,
                entryId,
                lang,
                id,
                bulletId,
                after,
              );
            });
            focusField(bulletKey(sid, entryId, id), 0);
          },
          onBulletBackspace: (block, bulletId, text) => {
            if (text.trim()) return;
            const [sid, entryId] = block.split(":");
            updateCv((d) =>
              cvEdit.removeBullet(d, profile, sid, entryId, bulletId),
            );
            if (!isLocal(bulletId)) toast(t("editor.pointRemovedFromThisCv"));
          },
          onParagraphEnter: (id, before, after) => {
            const nextId = newId();
            updateLetter((d) => {
              const index = d.paragraphs.findIndex((p) => p.id === id);
              const paragraphs = [...d.paragraphs];
              paragraphs.splice(
                index,
                1,
                { id, text: before.trimEnd() },
                { id: nextId, text: after.trimStart() },
              );
              return { ...d, paragraphs };
            });
            focusField(`p:${nextId}`, 0);
          },
          onParagraphBackspace: (id, text) => {
            if (doc.kind !== "letter") return;
            const index = doc.paragraphs.findIndex((p) => p.id === id);
            if (index <= 0) return;
            const previous = doc.paragraphs[index - 1];
            const join = previous.text && text ? " " : "";
            updateLetter((d) => ({
              ...d,
              paragraphs: d.paragraphs
                .map((p) =>
                  p.id === previous.id
                    ? { ...p, text: `${p.text}${join}${text}` }
                    : p,
                )
                .filter((p) => p.id !== id),
            }));
            focusField(`p:${previous.id}`, previous.text.length + join.length);
          },
          onDateClick: (el) => setDateAnchor(el),
          onEntryMetaClick: (sectionId, entryId, el) =>
            setEntryDetails({ sectionId, entryId, anchor: el }),
          dateClass: editableClass,
          ...blockBars({
            doc,
            profile,
            lang,
            updateCv,
            updateLetter,
            details: entryDetails,
            setDetails: setEntryDetails,
            suppressedBlock: toolbarActive ? focus?.block : null,
            onAdd: (sectionId) => setAdding({ open: true, sectionId }),
            onReuse: (paragraphId) => {
              setSelected(`p:${paragraphId}`);
              setLeftTab("content");
              setLeftOpen(true);
            },
          }),
        };

  const switchLang = (next: Lang) => {
    if (next === lang) return;
    update((d) => {
      if (d.kind === "cv") return { ...d, lang: next };
      const before = labelsFor(d.lang);
      const after = labelsFor(next);
      return {
        ...d,
        lang: next,
        greeting: d.greeting === before.greeting ? after.greeting : d.greeting,
        closing: d.closing === before.closing ? after.closing : d.closing,
        subject:
          d.subject === subjectFor(application, d.lang)
            ? subjectFor(application, next)
            : d.subject,
      };
    });
    if (doc.kind === "letter" && next !== lang)
      toast(t("editor.rememberToTranslateYourParagraphs"));
  };

  // Paragraphs of every other letter, newest first, without duplicates.
  const paragraphs: ReusableParagraph[] = [];
  if (doc.kind === "letter") {
    const seen = new Set<string>();
    for (const letter of store.documents
      .filter((d) => d.kind === "letter" && d.id !== doc.id)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)))
      if (letter.kind === "letter")
        for (const p of letter.paragraphs) {
          const text = p.text.trim();
          if (text && !seen.has(text)) {
            seen.add(text);
            paragraphs.push({ text, from: letter.title, lang: letter.lang });
          }
        }
  }

  const afterSheet =
    !readOnly && !reviewing ? (
      doc.kind === "cv" ? (
        <button
          type="button"
          onClick={() => setAdding({ open: true, sectionId: null })}
          className={styles.addContentBtn}
        >
          <Icon name="plus" size="sm" className={styles.accentIcon} />
          {t("editor.addSectionOrEntry")}
          {hiddenCount > 0 && (
            <span className={styles.hiddenBadge}>
              {tPlural("editor.hiddenCount", hiddenCount)}
            </span>
          )}
        </button>
      ) : (
        <div className={styles.letterAfter}>
          <Button
            size="sm"
            variant="secondary"
            icon="plus"
            onClick={() => {
              const id = newId();
              updateLetter((d) => ({
                ...d,
                paragraphs: [...d.paragraphs, { id, text: "" }],
              }));
              focusField(`p:${id}`, 0);
            }}
          >
            {t("editor.addAParagraph")}
          </Button>
          <Button
            size="sm"
            variant="ghost"
            icon="copy"
            onClick={() => {
              setLeftTab("content");
              setLeftOpen(true);
            }}
          >
            {t("editor.reuseAParagraph")}
            {paragraphs.length > 0 && (
              <span className={styles.countHint}>({paragraphs.length})</span>
            )}
          </Button>
        </div>
      )
    ) : undefined;

  return (
    <div className={styles.workspace}>
      <EditorHeader
        doc={doc}
        readOnly={readOnly}
        reviewing={reviewing}
        pagination={pagination}
        siblings={siblings}
        onSwitchDoc={switchDoc}
        onCreateCounterpart={createCounterpart}
        onLang={switchLang}
        history={{ undo, redo, canUndo, canRedo }}
        save={save}
        contentOpen={showLeftDrawer}
        leftTab={activeLeftTab}
        onContent={setLeftOpen}
        onLeftTab={setLeftTab}
        assistantOpen={assistantOpen}
        onAssistant={setAssistantOpen}
      />

      {readOnly && <SentBanner doc={doc} />}

      {reviewing && (
        <ReviewBar
          count={proposals.length}
          onAcceptAll={acceptAll}
          onRejectAll={rejectAll}
        />
      )}

      <div className={styles.body}>
        {showLeftDrawer && (
          <aside
            aria-label={
              activeLeftTab === "offer"
                ? t("editor.offer")
                : t("editor.content")
            }
            data-resizing={leftPanel.resizing ? "" : undefined}
            style={{ "--left-w": `${leftPanel.width}px` } as CSSProperties}
            onKeyDown={(e) => {
              if (
                e.key === "Escape" &&
                !e.currentTarget.querySelector(":popover-open")
              )
                setLeftOpen(false);
            }}
            className={styles.leftDrawer}
          >
            <ResizeHandle
              bindings={leftPanel.bindHandle("right")}
              label={t("editor.resizeLeftPanel")}
              title={t("shell.resizeHint")}
              className={styles.drawerHandle}
            />
            {application && !readOnly && (
              <div className={styles.leftTabsWrap}>
                <Segmented
                  size="sm"
                  fullWidth
                  label={t("editor.panelTabs")}
                  value={activeLeftTab}
                  onChange={setLeftTab}
                  options={[
                    { value: "content", label: t("editor.content") },
                    { value: "offer", label: t("editor.offer") },
                  ]}
                />
              </div>
            )}
            <div className={styles.drawerBody}>
              {activeLeftTab === "offer" && application ? (
                <OfferPanel
                  application={application}
                  onClose={() => setLeftOpen(false)}
                />
              ) : doc.kind === "cv" ? (
                <ContentDrawer
                  doc={doc}
                  profile={profile}
                  hasPhoto={Boolean(photoSha)}
                  lang={lang}
                  favourites={store.settings.accents}
                  updateCv={updateCv}
                  readOnly={readOnly || reviewing}
                  selected={selected}
                  setHighlight={setHighlight}
                  onAddContent={() =>
                    setAdding({ open: true, sectionId: null })
                  }
                  onClose={() => setLeftOpen(false)}
                />
              ) : (
                <LetterPanel
                  doc={doc}
                  favourites={store.settings.accents}
                  hasPhone={Boolean(profile.contact.phone)}
                  update={updateLetter}
                  readOnly={readOnly || reviewing}
                  application={application}
                  paragraphs={paragraphs}
                  selected={selected}
                  onClose={() => setLeftOpen(false)}
                />
              )}
            </div>
          </aside>
        )}

        <Canvas
          version={version}
          onPaginate={onPaginate}
          containerRef={container}
          afterSheet={afterSheet}
          overlay={
            <>
              {focus && toolbarActive && (
                <TextToolbar
                  focus={focus}
                  container={container}
                  view={view as CvView}
                  doc={doc}
                  profile={profile}
                  lang={lang}
                  updateCv={updateCv}
                  onDone={() => setFocus(null)}
                />
              )}
              {reviewing && (
                <ProposalControls
                  proposals={proposals}
                  container={container}
                  version={version}
                  onAccept={acceptOne}
                  onReject={rejectOne}
                />
              )}
            </>
          }
        >
          {view && shown.kind === "cv" ? (
            <CvPaper
              view={view as CvView}
              edit={editing}
              highlight={highlight}
              marks={marks}
              paged
            />
          ) : (
            <LetterPaper
              view={view as ReturnType<typeof letterView>}
              edit={editing}
              highlight={highlight}
              marks={marks}
              paged
            />
          )}
        </Canvas>

        {assistantOpen && !readOnly && (
          <aside
            aria-label={t("nav.assistant")}
            data-resizing={assistantPanel.resizing ? "" : undefined}
            style={
              { "--assistant-w": `${assistantPanel.width}px` } as CSSProperties
            }
            onKeyDown={(e) => {
              if (
                e.key === "Escape" &&
                !e.currentTarget.querySelector(":popover-open")
              )
                setAssistantOpen(false);
            }}
            className={styles.assistantDrawer}
          >
            <ResizeHandle
              bindings={assistantPanel.bindHandle("left")}
              label={t("shell.resizeAssistant")}
              title={t("shell.resizeHint")}
              className={styles.drawerHandle}
            />
            <Suspense
              fallback={
                <div className={styles.assistantLoading}>
                  <Spinner />
                </div>
              }
            >
              <Assistant
                editor={{
                  doc,
                  application,
                  pagination,
                  proposals,
                  decisions,
                  onProposals: setProposals,
                  onAccept: acceptOne,
                  onReject: rejectOne,
                  onAcceptAll: acceptAll,
                  onRejectAll: rejectAll,
                }}
                onClose={() => setAssistantOpen(false)}
              />
            </Suspense>
          </aside>
        )}
      </div>

      {doc.kind === "letter" && dateAnchor && (
        <DatePopover
          anchor={dateAnchor}
          doc={doc}
          onClose={() => setDateAnchor(null)}
          update={updateLetter}
        />
      )}

      {doc.kind === "cv" && entryDetails && !readOnly && !reviewing && (
        <EntryDetailsPopover
          key={`${entryDetails.sectionId}:${entryDetails.entryId}`}
          anchor={entryDetails.anchor}
          sectionId={entryDetails.sectionId}
          entryId={entryDetails.entryId}
          doc={doc}
          profile={profile}
          lang={lang}
          updateCv={updateCv}
          onClose={() => setEntryDetails(null)}
        />
      )}

      {doc.kind === "cv" && adding.open && !readOnly && (
        <AddContentDialog
          key={adding.sectionId ?? "any"}
          open={adding.open}
          onClose={() => setAdding({ open: false })}
          initialSectionId={adding.sectionId}
          doc={doc}
          profile={profile}
          lang={lang}
          updateCv={updateCv}
        />
      )}
    </div>
  );
}
