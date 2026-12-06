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
import { docLabels } from "@carnet/core/labels";
import {
  CvPaper,
  type EditableText,
  LetterPaper,
  type PageEditing,
} from "@carnet/core/paper";
import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { Editable, editableClass, focusField } from "~/components/editable";
import { Icon } from "~/components/icons";
import { toast } from "~/components/overlays";
import { Button, Spinner } from "~/components/ui";
import { t } from "~/i18n";
import { cvView, letterView } from "~/lib/docs";
import { subjectFor } from "~/lib/letter";
import { usePhone } from "~/lib/media";
import { onePage, type Pagination, same } from "~/lib/paginate";
import { readPref, writePref } from "~/lib/prefs";
import { newId, useStore } from "~/lib/store";
import type { CvDoc, Doc, Lang, LetterDoc } from "~/lib/types";
import { AddContentDialog } from "./add-content";
import { blockBars } from "./block-bars";
import { Canvas } from "./canvas";
import { ContentDrawer } from "./content-drawer";
import { DatePopover } from "./date-popover";
import { EditorHeader, SentBanner } from "./editor-header";
import { EntryDetailsPopover } from "./entry-details";
import { LetterPanel } from "./letter-panel";
import { ProposalControls, ReviewBar, useProposals } from "./proposals";
import { type Focus, TextToolbar } from "./text-toolbar";
import { useDocument } from "./use-document";

const Assistant = lazy(() => import("~/ai/panel"));

export interface ReusableParagraph {
  text: string;
  from: string;
  lang: Lang;
}

/** A side panel, open or closed as it was last left (a sent copy opens without). */
function usePanel(key: string, readOnly: boolean) {
  const [open, setOpen] = useState(() => !readOnly && readPref(key) === "open");
  const keep = (next: boolean) => {
    setOpen(next);
    writePref(key, next ? "open" : "closed");
  };
  return [open, keep] as const;
}

export function Editor({ initial }: { initial: Doc }) {
  const store = useStore();
  const storedDoc = store.documents.find((d) => d.id === initial.id);
  const readOnly = Boolean(storedDoc?.sentAt ?? initial.sentAt);
  // On a phone the page is a preview: read and print, edit on a wider screen.
  const phone = usePhone();
  // Lock Ctrl+Z while proposals are under review (wired via ref below).
  const reviewingRef = useRef(false);
  const { doc, update, undo, redo, canUndo, canRedo, save } = useDocument(
    initial,
    readOnly,
    reviewingRef,
  );
  const source = { profile: store.profile, settings: store.settings };
  const profile = doc.frozen?.profile ?? store.profile;
  const application =
    store.applications.find((a) => a.id === doc.applicationId) ?? null;
  const lang = doc.lang;

  const [highlight, setHighlight] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [focus, setFocus] = useState<Focus | null>(null);
  const [pagination, setPagination] = useState<Pagination>(onePage);
  const [leftOpen, keepLeft] = usePanel("carnet-editor-left", readOnly);
  const [assistantOpen, keepAssistant] = usePanel(
    "carnet-editor-assistant",
    readOnly,
  );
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

  useEffect(() => {
    document.title = `${doc.title} · Carnet`;
  }, [doc.title]);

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
    if (next.pages !== before)
      toast(
        next.pages === 1
          ? t(
              "Le document tient maintenant sur une page.",
              "The document now fits on one page.",
            )
          : t(
              `Le document fait maintenant ${next.pages} pages.`,
              `The document now takes ${next.pages} pages.`,
            ),
      );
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

  const editing: PageEditing | undefined =
    readOnly || reviewing || phone
      ? undefined
      : {
          lang,
          renderText,
          placeholders: {
            headline: t("Titre", "Headline"),
            newBullet: t(
              "Nouveau point (ce CV seulement)",
              "New point (this CV only)",
            ),
            recipient: t("Destinataire", "Recipient"),
            placeDate: t("Lieu, date", "Place, date"),
            subject: t("Objet de la lettre", "Subject of the letter"),
            greeting: docLabels[lang].greeting,
            paragraph: t("Écrivez ici…", "Write here…"),
            closing: docLabels[lang].closing,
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
            if (!isLocal(bulletId))
              toast(
                t(
                  "Point retiré de ce CV (il reste dans le profil)",
                  "Point removed from this CV (it stays in the profile)",
                ),
              );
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
            onAdd: (sectionId) => setAdding({ open: true, sectionId }),
            onReuse: (paragraphId) => {
              setSelected(`p:${paragraphId}`);
              setLeftOpen(true);
            },
          }),
        };

  const switchLang = (next: Lang) => {
    if (next === lang) return;
    update((d) => {
      if (d.kind === "cv") return { ...d, lang: next };
      const before = docLabels[d.lang];
      const after = docLabels[next];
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
      toast(
        t(
          "Pensez à traduire vos paragraphes (l'assistant peut le faire)",
          "Remember to translate your paragraphs (the assistant can)",
        ),
      );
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
    !readOnly && !reviewing && !phone ? (
      doc.kind === "cv" ? (
        <button
          type="button"
          onClick={() => setAdding({ open: true, sectionId: null })}
          className="flex w-full items-center justify-center gap-2 rounded-lg border border-dashed border-line-strong bg-surface/70 px-4 py-2.5 text-sm font-medium text-ink-2 transition-colors hover:border-accent hover:bg-surface hover:text-ink"
        >
          <Icon name="plus" size="sm" className="text-accent" />
          {t("Ajouter une section ou un élément", "Add section or entry")}
          {hiddenCount > 0 && (
            <span className="rounded-full bg-sunken px-2 py-0.5 text-xs text-ink-3 tabular-nums">
              {t(
                `${hiddenCount} masqué${hiddenCount > 1 ? "s" : ""}`,
                `${hiddenCount} hidden`,
              )}
            </span>
          )}
        </button>
      ) : (
        <div className="flex flex-wrap items-center justify-center gap-2">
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
            {t("Ajouter un paragraphe", "Add a paragraph")}
          </Button>
          <Button
            size="sm"
            variant="ghost"
            icon="copy"
            onClick={() => setLeftOpen(true)}
          >
            {t("Réutiliser un paragraphe", "Reuse a paragraph")}
            {paragraphs.length > 0 && (
              <span className="text-xs text-ink-3 tabular-nums">
                ({paragraphs.length})
              </span>
            )}
          </Button>
        </div>
      )
    ) : undefined;

  return (
    <div className="flex h-dvh flex-col">
      <EditorHeader
        doc={doc}
        readOnly={readOnly}
        phone={phone}
        reviewing={reviewing}
        onLang={switchLang}
        history={{ undo, redo, canUndo, canRedo }}
        save={save}
        contentOpen={leftOpen}
        onContent={setLeftOpen}
        assistantOpen={assistantOpen}
        onAssistant={setAssistantOpen}
      />

      {phone && !readOnly && (
        <div className="border-b border-line bg-sunken px-4 py-2 text-center text-sm text-ink-2">
          {t(
            "Sur un téléphone, le document s'affiche tel qu'il s'imprime. Pour le modifier, utilisez un écran plus large.",
            "On a phone, the document shows as it prints. To edit it, use a wider screen.",
          )}
        </div>
      )}

      {readOnly && <SentBanner doc={doc} />}

      {reviewing && (
        <ReviewBar
          count={proposals.length}
          onAcceptAll={acceptAll}
          onRejectAll={rejectAll}
        />
      )}

      <div className="relative flex min-h-0 flex-1">
        {leftOpen && !readOnly && !phone && (
          <aside className="flex w-80 shrink-0 flex-col border-r border-line bg-surface max-lg:fixed max-lg:top-14 max-lg:bottom-0 max-lg:left-0 max-lg:z-30 max-lg:w-[min(22rem,100vw)] max-lg:shadow-xl">
            {doc.kind === "cv" ? (
              <ContentDrawer
                doc={doc}
                profile={profile}
                lang={lang}
                favourites={store.settings.accents}
                updateCv={updateCv}
                readOnly={readOnly || reviewing}
                selected={selected}
                setHighlight={setHighlight}
                onAddContent={() => setAdding({ open: true, sectionId: null })}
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
          </aside>
        )}

        <Canvas
          version={version}
          onPaginate={onPaginate}
          containerRef={container}
          afterSheet={afterSheet}
          overlay={
            <>
              {focus &&
                !readOnly &&
                !reviewing &&
                !phone &&
                doc.kind === "cv" && (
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

        {assistantOpen && !readOnly && !phone && (
          <aside className="flex w-96 shrink-0 flex-col border-l border-line bg-surface max-lg:fixed max-lg:top-14 max-lg:right-0 max-lg:bottom-0 max-lg:z-30 max-lg:w-[min(24rem,100vw)] max-lg:shadow-xl">
            <Suspense
              fallback={
                <div className="flex flex-1 items-center justify-center text-ink-3">
                  <Spinner />
                </div>
              }
            >
              <Assistant
                doc={doc}
                application={application}
                pagination={pagination}
                proposals={proposals}
                decisions={decisions}
                onProposals={setProposals}
                onAccept={acceptOne}
                onReject={rejectOne}
                onAcceptAll={acceptAll}
                onRejectAll={rejectAll}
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
