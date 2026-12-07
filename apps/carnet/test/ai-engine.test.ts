import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  CONVERSATION_VERSION,
  migrateConversation,
  newConversation,
} from "~/ai/chat";
import { extractJson } from "~/ai/diff";
import { readImportedProfile, repairProfile } from "~/ai/import-cv-parse";
import {
  buildScrubber,
  restorePlaceholders,
  stripCvContact,
} from "~/ai/privacy";
import { readPasted } from "~/ai/prompt";
import {
  handleToolCall,
  pendingEditorProposals,
  setDraftLogged,
  stripTrailingFailedTurn,
  syncLiveEditorDecisions,
  unreportedDecisions,
  updateBatchDecisions,
  updateCreateDocDecision,
} from "~/ai/proposals";
import {
  applyActionProposal,
  applyCreateDoc,
  validateActionBatch,
  validateCreateDoc,
} from "~/ai/tools";
import { emptyStore, getStore, mutate } from "~/lib/store";
import type { Application, LetterDoc, Store } from "~/lib/types";

function resetStore(next: Store) {
  if (!("indexedDB" in globalThis)) {
    // Minimal silent stub so background store saves don't log ReferenceError in Node tests.
    Object.defineProperty(globalThis, "indexedDB", {
      value: {
        open: () => {
          const req = {
            result: {
              objectStoreNames: { contains: () => true },
              createObjectStore: () => {},
              close: () => {},
              onversionchange: null,
              transaction: () => {
                const tx = {
                  oncomplete: null as (() => void) | null,
                  onerror: null,
                  onabort: null,
                  error: null,
                  objectStore: () => ({
                    put: () => {
                      const r = { result: undefined };
                      queueMicrotask(() => tx.oncomplete?.());
                      return r;
                    },
                    get: () => {
                      const r = { result: undefined };
                      queueMicrotask(() => tx.oncomplete?.());
                      return r;
                    },
                    delete: () => {
                      const r = { result: undefined };
                      queueMicrotask(() => tx.oncomplete?.());
                      return r;
                    },
                  }),
                };
                return tx;
              },
            },
            onsuccess: null as (() => void) | null,
            onupgradeneeded: null,
            onerror: null,
            onblocked: null,
          };
          queueMicrotask(() => req.onsuccess?.());
          return req;
        },
      },
      configurable: true,
    });
  }
  mutate((s) => {
    Object.assign(s, structuredClone(next));
  });
}

function makeApplication(overrides: Partial<Application> = {}): Application {
  return {
    id: "app1",
    company: "Studio Pastel",
    position: "Chargé de communication",
    location: "Namur",
    contact: "Mme Anne Dubois (RH) <anne.dubois@example.com>",
    kind: "offer",
    channel: "company_site",
    lang: "fr",
    offerUrl: "",
    reference: "",
    description: "",
    offer: null,
    status: "sent",
    appliedOn: "2026-11-18",
    next: { date: "2026-12-10", note: "Relancer" },
    notes: "",
    events: [],
    createdAt: "2026-11-18T10:00:00.000Z",
    updatedAt: "2026-11-18T10:00:00.000Z",
    ...overrides,
  };
}

function makeLetter(overrides: Partial<LetterDoc> = {}): LetterDoc {
  return {
    id: "letter1",
    kind: "letter",
    title: "Lettre – Studio Pastel",
    lang: "fr",
    applicationId: "app1",
    showPhone: true,
    accent: "#1f4e8c",
    sentAt: "",
    frozen: null,
    headline: {},
    recipient: "Mme Anne Dubois\nStudio Pastel",
    place: "Spa",
    date: "2026-12-07",
    subject: "Candidature",
    greeting: "Bonjour Madame Anne,",
    paragraphs: [{ id: "p1", text: "Premier paragraphe." }],
    closing: "Cordialement,",
    signature: "",
    createdAt: "2026-12-07T10:00:00.000Z",
    updatedAt: "2026-12-07T10:00:00.000Z",
    ...overrides,
  };
}

describe("ai/privacy word-boundary rules", () => {
  it("never corrupts ordinary or accented words containing short names or contacts", () => {
    const store = emptyStore("fr");
    store.profile.name = "Art";
    store.profile.contact.phone = "+32 470 12 34 56";
    store.profile.contact.location = { city: "Spa" };
    store.applications.push(
      makeApplication({
        id: "a1",
        contact: "Ana",
      }),
      makeApplication({
        id: "a2",
        contact: "Anne",
      }),
      makeApplication({
        id: "a3",
        contact: "Marc",
      }),
    );

    const scrubber = buildScrubber(store);
    const input =
      "Un article sur une startup et un partenaire pour l'analyse de l'année du marché et de la démarche avec Art, d'Anne, Ana et Marc.";
    const scrubbed = scrubber.scrub(input);

    assert.ok(scrubbed.includes("article"), scrubbed);
    assert.ok(scrubbed.includes("startup"), scrubbed);
    assert.ok(scrubbed.includes("partenaire"), scrubbed);
    assert.ok(scrubbed.includes("analyse"), scrubbed);
    assert.ok(scrubbed.includes("année"), scrubbed);
    assert.ok(scrubbed.includes("marché"), scrubbed);
    assert.ok(scrubbed.includes("démarche"), scrubbed);
    assert.ok(scrubbed.includes("{{name}}"), scrubbed);
    assert.ok(scrubbed.includes("d'{{contact}}"), scrubbed);
    assert.doesNotMatch(scrubbed, /(?<![\p{L}\p{N}])Art(?![\p{L}\p{N}])/u);
    assert.doesNotMatch(scrubbed, /(?<![\p{L}\p{N}])Anne(?![\p{L}\p{N}])/u);
    assert.doesNotMatch(scrubbed, /(?<![\p{L}\p{N}])Ana(?![\p{L}\p{N}])/u);
    assert.doesNotMatch(scrubbed, /(?<![\p{L}\p{N}])Marc(?![\p{L}\p{N}])/u);
  });

  it("enforces Unicode word boundaries on letter place_and_date and greeting", () => {
    const store = emptyStore("fr");
    store.profile.name = "John Doe";
    store.profile.contact.location = { city: "Spa" };
    const app = makeApplication({
      contact: "Mme Anne Dubois (RH) <anne@example.com>",
    });
    store.applications.push(app);
    const letter = makeLetter({ place: "Spa" });
    const scrubber = buildScrubber(store, app);

    const placeDate = scrubber.scrubLetterField(
      "place_and_date",
      "Espace coworking à Spa, le 7 décembre 2026",
      letter,
      app,
    );
    assert.equal(placeDate, "Espace coworking à {{city}}, le 7 décembre 2026");

    const greeting = scrubber.scrubLetterField(
      "greeting",
      "Bonjour Madame Anne, belle année !",
      letter,
      app,
    );
    assert.ok(greeting.includes("année"), greeting);
    assert.ok(greeting.includes("{{contact}}"), greeting);
    assert.doesNotMatch(greeting, /(?<![\p{L}\p{N}])Anne(?![\p{L}\p{N}])/u);
  });

  it("enforces digit boundaries on phones and keeps CV date ranges intact in stripCvContact", () => {
    const store = emptyStore("fr");
    store.profile.contact.phone = "0470123456";
    const scrubber = buildScrubber(store);
    const scrubbed = scrubber.scrub("Ref 99047012345688 tel 0470 12 34 56");
    assert.ok(scrubbed.includes("99047012345688"), scrubbed);
    assert.ok(scrubbed.includes("tel {{phone}}"), scrubbed);

    const cv = [
      "Alex Exemple",
      "alex@example.org · +32 470 12 34 56",
      "09/2021 - 08/2024 · Chargé de communication",
      "2021-03 – 2024-08 · Projet web",
      "2018-2021 · Bachelier",
    ].join("\n");
    const stripped = stripCvContact(cv);
    assert.equal(stripped.extracted.email, "alex@example.org");
    assert.equal(stripped.extracted.phone, "+32 470 12 34 56");
    assert.equal(stripped.removedCount, 2);
    assert.ok(stripped.cleaned.includes("09/2021 - 08/2024"), stripped.cleaned);
    assert.ok(stripped.cleaned.includes("2021-03 – 2024-08"), stripped.cleaned);
    assert.ok(stripped.cleaned.includes("2018-2021"), stripped.cleaned);
  });

  it("restores placeholders safely when values contain $ characters", () => {
    const store = emptyStore("en");
    store.profile.name = "Jane $& Doe";
    store.profile.contact.location = { city: "Namur" };
    const restored = restorePlaceholders("Signed {{name}} in {{city}}", store);
    assert.equal(restored, "Signed Jane $& Doe in Namur");
  });
});

describe("ai/diff extractJson", () => {
  it("preserves French guillemets « » with trailing commas and comments", () => {
    const raw = `Voici la réponse :
\`\`\`json
{
  // Proposition en français
  "message": "Vérifiez « Power BI » et « Meta Business Suite ».",
  "edits": [
    { "op": "set_text", "key": "headline", "text": "Chargé « communication »", },
  ],
}
\`\`\``;
    const parsed = extractJson(raw);
    assert.equal(parsed.ok, true);
    if (parsed.ok) {
      const value = parsed.value as {
        message: string;
        edits: { text: string }[];
      };
      assert.equal(
        value.message,
        "Vérifiez « Power BI » et « Meta Business Suite ».",
      );
      assert.equal(value.edits[0].text, "Chargé « communication »");
    }
  });

  it("preserves English curly quotes inside strings when repairing trailing commas", () => {
    const raw = '{"message": "Check “Power BI” carefully.", "edits": [],}';
    const parsed = extractJson(raw);
    assert.equal(parsed.ok, true);
    if (parsed.ok) {
      assert.equal(
        (parsed.value as { message: string }).message,
        "Check “Power BI” carefully.",
      );
    }
  });

  it("repairs curly-quote delimiters while leaving French guillemets untouched", () => {
    const raw = "{“message”: “Bonjour « Jean »”, “edits”: []}";
    const parsed = extractJson(raw);
    assert.equal(parsed.ok, true);
    if (parsed.ok) {
      assert.deepEqual(parsed.value, {
        message: "Bonjour « Jean »",
        edits: [],
      });
    }
  });

  it("prefers ```json fences over earlier non-JSON fences and ignores stray braces in prose", () => {
    const multiFence = [
      "Note:\n```\nnot json {at all}\n```",
      '```json\n{"message": "OK", "edits": []}\n```',
    ].join("\n\n");
    const fromFence = extractJson(multiFence);
    assert.deepEqual(fromFence, {
      ok: true,
      value: { message: "OK", edits: [] },
    });

    const withProseBraces =
      'Format {message, edits} below:\n{"message": "Clean", "edits": []}\nHope {this} helps!';
    const fromProse = extractJson(withProseBraces);
    assert.deepEqual(fromProse, {
      ok: true,
      value: { message: "Clean", edits: [] },
    });
  });

  it("supports top-level JSON arrays for readPasted", () => {
    const raw =
      '```json\n[{"op": "set_text", "key": "headline", "text": "Designer"}]\n```';
    const pasted = readPasted(raw);
    assert.equal(pasted.ok, true);
    if (pasted.ok) {
      assert.equal(pasted.value.edits.length, 1);
    }
  });
});

describe("ai/chat & ai/proposals unified persistence and undo state machine", () => {
  it("migrates legacy v1 conversations with 4 proposal maps to unified v2 proposals", () => {
    const legacy = {
      version: 1,
      id: "doc-1",
      system: "sys",
      items: [],
      sent: { today: "abc" },
      batches: {
        c1: {
          proposals: [
            {
              id: "p1",
              edit: { op: "set_text", key: "headline", text: "New" },
              lang: "fr",
              label: "Headline",
              before: "Old",
              after: "New",
              block: "header",
              unknown: [],
              source: "c1",
            },
          ],
          errors: [],
          decisions: { p1: "accepted" },
          reported: true,
        },
      },
      actionBatches: {
        c2: {
          proposals: [
            {
              id: "a1",
              action: {
                action: "create_application",
                company: "Acme",
                position: "",
                kind: "offer",
              },
              label: "Create Acme",
              summary: "",
              reason: "",
            },
          ],
          errors: [],
          decisions: {},
        },
      },
      profileBatches: {
        c3: {
          proposals: [
            {
              id: "pr1",
              edit: { op: "set_headline", lang: "fr", text: "Chef de projet" },
              label: "Titre",
              before: "",
              after: "Chef de projet",
              unknown: [],
              reason: "",
            },
          ],
          errors: [],
          decisions: { pr1: "refused" },
        },
      },
      docProposals: {
        c4: {
          proposal: {
            id: "c4-doc",
            spec: { kind: "letter", title: "Lettre Acme", lang: "fr" },
            label: "Lettre Acme",
            reason: "",
          },
          decision: "accepted",
          createdDocId: "doc-9",
          reported: true,
        },
      },
      createdAt: "2026-12-01T10:00:00.000Z",
      updatedAt: "2026-12-01T10:05:00.000Z",
    };

    const migrated = migrateConversation(legacy, "doc-1");
    assert.ok(migrated);
    assert.equal(migrated.version, CONVERSATION_VERSION);
    assert.equal(migrated.proposals.c1?.kind, "doc_edits");
    assert.equal(migrated.proposals.c2?.kind, "actions");
    assert.equal(migrated.proposals.c3?.kind, "profile");
    assert.equal(migrated.proposals.c4?.kind, "create_doc");
    if (migrated.proposals.c1?.kind === "doc_edits") {
      assert.deepEqual(migrated.proposals.c1.reported, { p1: "accepted" });
    }
    if (migrated.proposals.c4?.kind === "create_doc") {
      assert.equal(migrated.proposals.c4.reportedDecision, "accepted");
      assert.equal(migrated.proposals.c4.createdDocId, "doc-9");
    }
  });

  it("re-hydrates pending editor proposals after reload and reverts decisions cleanly on Undo", () => {
    const conv = newConversation("cv-1", "sys", "fr");
    const p1 = {
      id: "p1",
      edit: { op: "set_text" as const, key: "headline", text: "One" },
      lang: "fr",
      label: "Titre",
      before: "Zero",
      after: "One",
      block: "header",
      unknown: [],
      source: "call-1",
    };
    const p2 = {
      id: "p2",
      edit: { op: "set_text" as const, key: "summary", text: "Two" },
      lang: "fr",
      label: "Résumé",
      before: "Old",
      after: "Two",
      block: "summary",
      unknown: [],
      source: "call-1",
    };
    conv.items.push({
      kind: "assistant",
      id: "asst-1",
      text: "Deux propositions.",
      calls: [{ id: "call-1", name: "propose_edits", input: {} }],
      provider: "anthropic",
      model: "claude-haiku-5-5",
      stop: "tool",
      at: "2026-12-07T10:00:00.000Z",
    });
    conv.proposals["call-1"] = {
      kind: "doc_edits",
      proposals: [p1, p2],
      errors: [],
      decisions: {},
    };
    conv.proposals["call-ext"] = {
      kind: "doc_edits",
      documentId: "other-doc",
      proposals: [{ ...p1, id: "p-other" }],
      errors: [],
      decisions: {},
    };

    // Simulate reload: pendingEditorProposals restores only cv-1's undecided edits.
    assert.deepEqual(
      pendingEditorProposals(conv, "cv-1").map((p) => p.id),
      ["p1", "p2"],
    );

    // Accept p1 only, report turn 1, then accept p2 in turn 2: both are reported individually.
    const afterP1 = syncLiveEditorDecisions(conv, "cv-1", { p1: "accepted" });
    assert.ok(afterP1);
    assert.deepEqual(
      pendingEditorProposals(afterP1, "cv-1").map((p) => p.id),
      ["p2"],
    );
    const rep1 = unreportedDecisions(afterP1);
    assert.equal(rep1.report, "Accepted: Titre.");

    const afterP2 = updateBatchDecisions(rep1.conversation, "call-1", {
      p2: "refused",
    });
    const rep2 = unreportedDecisions(afterP2);
    assert.equal(rep2.report, "Refused: Résumé.");
    assert.equal(unreportedDecisions(rep2.conversation).report, "");

    // Undo on ActionBatchRecord clears both decision AND persisted navigation link.
    let withAction = newConversation("@carnet", "sys", "fr");
    withAction.proposals["act-1"] = {
      kind: "actions",
      proposals: [
        {
          id: "act-1-0",
          action: {
            action: "create_application",
            company: "Acme",
            position: "",
            kind: "offer",
          },
          label: "Créer Acme",
          summary: "",
          reason: "",
        },
      ],
      errors: [],
      decisions: {},
    };
    withAction = updateBatchDecisions(
      withAction,
      "act-1",
      { "act-1-0": "accepted" },
      { "act-1-0": "/applications/new1" },
    );
    assert.equal(
      withAction.proposals["act-1"]?.kind === "actions"
        ? withAction.proposals["act-1"].links?.["act-1-0"]
        : undefined,
      "/applications/new1",
    );
    // Undo reverts decision back to undefined (pending) and removes link!
    withAction = updateBatchDecisions(withAction, "act-1", {
      "act-1-0": undefined,
    });
    assert.equal(
      withAction.proposals["act-1"]?.kind === "actions"
        ? withAction.proposals["act-1"].decisions["act-1-0"]
        : "wrong",
      undefined,
    );
    assert.equal(
      withAction.proposals["act-1"]?.kind === "actions"
        ? withAction.proposals["act-1"].links?.["act-1-0"]
        : "wrong",
      undefined,
    );
    assert.equal(unreportedDecisions(withAction).report, "");

    // Undo on CreateDocRecord clears decision AND createdDocId back to pending.
    let withDoc = newConversation("@carnet", "sys", "fr");
    withDoc.proposals["doc-call"] = {
      kind: "create_doc",
      proposal: {
        id: "doc-call-doc",
        spec: { kind: "letter", title: "Lettre Acme", lang: "fr" },
        label: "Lettre Acme",
        reason: "",
      },
    };
    withDoc = updateCreateDocDecision(withDoc, "doc-call", "accepted", "d-123");
    assert.equal(
      withDoc.proposals["doc-call"]?.kind === "create_doc"
        ? withDoc.proposals["doc-call"].createdDocId
        : undefined,
      "d-123",
    );
    withDoc = updateCreateDocDecision(withDoc, "doc-call", undefined);
    if (withDoc.proposals["doc-call"]?.kind === "create_doc") {
      assert.equal(withDoc.proposals["doc-call"].decision, undefined);
      assert.equal(withDoc.proposals["doc-call"].createdDocId, undefined);
    }

    // Draft message logged flag persists and reverts cleanly.
    const draft = { application: "app1", subject: "Suivi", body: "Bonjour" };
    let withDraft = setDraftLogged(withDoc, "draft-1", draft, true);
    assert.equal(
      withDraft.proposals["draft-1"]?.kind === "draft_message"
        ? withDraft.proposals["draft-1"].logged
        : false,
      true,
    );
    withDraft = setDraftLogged(withDraft, "draft-1", draft, false);
    assert.equal(
      withDraft.proposals["draft-1"]?.kind === "draft_message"
        ? withDraft.proposals["draft-1"].logged
        : true,
      false,
    );
  });

  it("names the document of every propose_edits batch, open in the editor or not", () => {
    const store = emptyStore("fr");
    const open = makeLetter();
    const other = makeLetter({
      id: "letter2",
      title: "Lettre – Atelier Nord",
      applicationId: null,
    });
    store.applications.push(makeApplication());
    store.documents.push(open, other);
    resetStore(store);
    const propose = (id: string, input: object) =>
      handleToolCall({
        call: { id, name: "propose_edits", input },
        store: getStore(),
        conversation: null,
        editorDoc: open,
        pendingEditor: [],
      });
    const subject = { op: "set_text", key: "subject", text: "Candidature" };

    // The open document, asked for from either thread: on the page, and named,
    // so the workspace thread can still apply it from another page.
    const live = propose("c-live", { edits: [subject] });
    assert.equal(live.liveProposals?.length, 1);
    assert.equal(live.handled.proposal?.kind, "doc_edits");
    if (live.handled.proposal?.kind === "doc_edits")
      assert.equal(live.handled.proposal.documentId, "letter1");

    // Another draft: a review card for that one, never the open page.
    const card = propose("c-card", { documentId: "letter2", edits: [subject] });
    assert.equal(card.liveProposals, undefined);
    if (card.handled.proposal?.kind === "doc_edits")
      assert.equal(card.handled.proposal.documentId, "letter2");
    else assert.fail("expected a doc_edits batch");
  });

  it("strips only the trailing failed turn and resets sent fingerprints for clean Retry", () => {
    const conv = newConversation("@carnet", "sys", "fr");
    conv.sent = { today: "hash1" };
    conv.items = [
      {
        kind: "user",
        id: "u1",
        text: "First prompt",
        context: "",
        at: "2026-12-07T10:00:00.000Z",
      },
      {
        kind: "assistant",
        id: "a1",
        text: "First answer",
        calls: [],
        provider: "anthropic",
        model: "claude-haiku-5-5",
        stop: "end",
        at: "2026-12-07T10:00:02.000Z",
      },
      {
        kind: "user",
        id: "u2",
        text: "Failing prompt",
        context: "",
        at: "2026-12-07T10:01:00.000Z",
      },
      {
        kind: "assistant",
        id: "a2",
        text: "",
        calls: [{ id: "read-1", name: "get_profile", input: {} }],
        provider: "anthropic",
        model: "claude-haiku-5-5",
        stop: "tool",
        at: "2026-12-07T10:01:01.000Z",
      },
      {
        kind: "results",
        id: "r1",
        results: [{ callId: "read-1", name: "get_profile", content: "{}" }],
        at: "2026-12-07T10:01:02.000Z",
      },
      {
        kind: "assistant",
        id: "a3",
        text: "",
        calls: [],
        provider: "anthropic",
        model: "claude-haiku-5-5",
        stop: "end",
        at: "2026-12-07T10:01:03.000Z",
        failed: "Request refused",
      },
    ];

    const prepared = stripTrailingFailedTurn(conv);
    assert.ok(prepared);
    assert.equal(prepared.prompt, "Failing prompt");
    assert.equal(prepared.conversation.items.length, 2);
    assert.deepEqual(prepared.conversation.sent, {});
  });
});

describe("ai/tools create_document letter title & add_event undo", () => {
  it("preserves custom letter title through saveDoc, keeps defaults for empty optional fields, and cleans up on undo", () => {
    const store = emptyStore("fr");
    store.profile.name = "John Doe";
    const app = makeApplication();
    store.applications.push(app);
    resetStore(store);

    const validated = validateCreateDoc(
      {
        kind: "letter",
        title: "Lettre – Studio Pastel (sur mesure)",
        lang: "fr",
        applicationId: app.id,
        greeting: "Bonjour {{contact}},",
        closing: "",
        paragraphs: ["Je souhaite rejoindre Studio Pastel."],
      },
      getStore(),
      "call-doc-1",
    );
    assert.ok(validated.proposal);
    const { doc, undo } = applyCreateDoc(validated.proposal);
    assert.equal(doc.kind, "letter");
    assert.equal(doc.title, "Lettre – Studio Pastel (sur mesure)");
    const saved = getStore().documents.find((d) => d.id === doc.id);
    assert.ok(saved && saved.kind === "letter");
    assert.equal(saved.title, "Lettre – Studio Pastel (sur mesure)");
    assert.equal(saved.greeting, "Bonjour Mme Anne Dubois,");
    // Empty optional `closing: ""` must NOT overwrite the default polite closing.
    assert.ok(saved.closing.length > 0);
    // Default subject derived from the linked application must be preserved.
    assert.ok(saved.subject.includes("Chargé de communication"));

    undo();
    assert.equal(
      getStore().documents.some((d) => d.id === doc.id),
      false,
    );
  });

  it("restores application status, appliedOn, and next step when undoing an add_event followup", () => {
    const store = emptyStore("fr");
    const app = makeApplication({
      status: "sent",
      appliedOn: "2026-11-18",
      next: { date: "2026-12-10", note: "Relancer" },
    });
    store.applications.push(app);
    resetStore(store);

    const batch = validateActionBatch(
      {
        actions: [
          {
            action: "add_event",
            applicationId: app.id,
            kind: "followup",
            date: "2026-12-07",
            note: "Relance envoyée",
          },
        ],
      },
      getStore(),
      "call-act",
    );
    assert.equal(batch.proposals.length, 1);

    const applied = applyActionProposal(batch.proposals[0]);
    const after = getStore().applications.find((a) => a.id === app.id);
    assert.equal(after?.events.length, 1);
    assert.equal(after?.next, null);

    applied.undo();
    const restored = getStore().applications.find((a) => a.id === app.id);
    assert.equal(restored?.events.length, 0);
    assert.deepEqual(restored?.next, { date: "2026-12-10", note: "Relancer" });
    assert.equal(restored?.appliedOn, "2026-11-18");
  });
});

describe("ai/import-cv-parse", () => {
  it("repairs model quirks and re-attaches locally stripped contact details", () => {
    const raw = `\`\`\`json
{
  "name": "Alex Exemple",
  "headline": { "fr": "Comptable « senior »" },
  "contact": {
    "location": "Liège",
    "website": "www.example.org",
  },
  "sections": [
    {
      "id": "experience",
      "kind": "entries",
      "title": { "fr": "Expérience" },
      "entries": [
        {
          "id": "Exp 1",
          "title": { "fr": "Comptable" },
          "period": { "start": "3/2021", "end": "present" },
          "highlights": ["Clôtures mensuelles"],
        },
      ],
    },
  ],
}
\`\`\``;
    const res = readImportedProfile(raw, {
      email: "alex@example.org",
      phone: "+32 470 12 34 56",
    });
    assert.ok("profile" in res, "error" in res ? res.error : "");
    if ("profile" in res) {
      assert.equal(res.profile.contact.email, "alex@example.org");
      assert.equal(res.profile.contact.phone, "+32 470 12 34 56");
      assert.equal(res.profile.contact.website, "https://www.example.org");
      const sec = res.profile.sections[0];
      assert.equal(sec.kind, "entries");
      if (sec.kind === "entries") {
        assert.equal(sec.entries[0].id, "e1");
        assert.equal(sec.entries[0].period?.start, "2021-03");
      }
    }

    const repaired = repairProfile({
      sections: [
        { id: "bad id", kind: "text", title: { fr: "A" }, text: { fr: "B" } },
      ],
    }) as {
      sections: { id: string }[];
    };
    assert.equal(repaired.sections[0].id, "s1");
  });
});
