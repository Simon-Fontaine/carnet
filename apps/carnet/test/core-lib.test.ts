import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { extractJson, wordDiff } from "~/ai/diff";
import {
  buildScrubber,
  restorePlaceholders,
  stripCvContact,
} from "~/ai/privacy";
import {
  addDays,
  daysBetween,
  endOf,
  parseDate,
  sortKey,
  startOf,
} from "~/lib/dates";
import { attention, isOpen, shownStatus, thisMonth } from "~/lib/insights";
import { readData } from "~/lib/read-data";
import { buildReport } from "~/lib/report";
import { match } from "~/lib/route-match";
import { emptyStore } from "~/lib/store";
import { DATA_FORMAT, DATA_VERSION, defaultSettings } from "~/lib/types";
import { eventInfo } from "~/lib/vocab";

describe("router.match", () => {
  it("extracts decoded route parameters and survives malformed percent-encoding", () => {
    assert.deepEqual(match("/applications/:id", "/applications/abc123"), {
      id: "abc123",
    });
    assert.deepEqual(match("/editor/:id", "/editor/my%20doc"), {
      id: "my doc",
    });
    assert.equal(match("/applications/:id", "/applications/%E0%A4%A"), null);
    assert.equal(match("/applications/:id", "/activities/abc"), null);
  });
});

describe("readData", () => {
  it("validates a well-formed store and rejects bad format or newer versions", async () => {
    const store = emptyStore("en");
    store.profile.name = "John Doe";
    const ok = await readData(store);
    assert.equal(ok.ok, true);

    const wrongFormat = await readData({ format: "other", version: 1 });
    assert.equal(wrongFormat.ok, false);

    const newer = await readData({
      ...store,
      format: DATA_FORMAT,
      version: DATA_VERSION + 1,
    });
    assert.equal(newer.ok, false);
  });

  it("deduplicates favourite accents and keeps defaultAccent included", async () => {
    const store = emptyStore("en");
    store.settings.accents = ["#1f4e8c", "#1f4e8c"];
    store.settings.defaultAccent = "#2f6b4f";
    const res = await readData(store);
    assert.equal(res.ok, true);
    if (res.ok) {
      assert.deepEqual(res.store.settings.accents, ["#2f6b4f", "#1f4e8c"]);
    }
  });
});

describe("dates & insights", () => {
  it("parses exact, approximate, and numeric dates cleanly", () => {
    const opts = { prefer: "past" as const, ref: "2026-12-01" };
    assert.deepEqual(parseDate("2026-12-06", opts), {
      ok: true,
      value: "2026-12-06",
    });
    assert.deepEqual(parseDate("15/12/2026", opts), {
      ok: true,
      value: "2026-12-15",
    });
    assert.deepEqual(parseDate("~2026-11", opts), {
      ok: true,
      value: "~2026-11",
    });
    assert.equal(startOf("~2026-11"), "2026-11-01");
    assert.equal(endOf("2026-02"), "2026-02-28");
    assert.equal(daysBetween("2026-12-01", "2026-12-15"), 14);
    assert.equal(addDays("2026-12-01", 7), "2026-12-08");
    assert.ok(sortKey("2026-11") < sortKey("2026-12-01"));
  });

  it("computes shownStatus, no-response threshold, attention, and monthly counts", () => {
    const store = emptyStore("en");
    store.applications.push({
      id: "a1",
      company: "Acme",
      position: "Engineer",
      location: "Namur",
      contact: "",
      kind: "offer",
      channel: "company_site",
      lang: "en",
      offerUrl: "",
      reference: "",
      description: "",
      offer: null,
      status: "sent",
      appliedOn: "2026-10-01",
      next: null,
      notes: "",
      events: [],
      createdAt: "2026-10-01T10:00:00.000Z",
      updatedAt: "2026-10-01T10:00:00.000Z",
    });

    assert.equal(
      shownStatus(store.applications[0], defaultSettings, "2026-10-20"),
      "sent",
    );
    assert.equal(
      shownStatus(store.applications[0], defaultSettings, "2026-11-15"),
      "no_response",
    );
    assert.equal(
      isOpen(store.applications[0], defaultSettings, "2026-11-15"),
      false,
    );

    // Waiting 20 days (>= staleDays 14, <= noResponseDays 30) triggers a quiet reminder.
    const att = attention(store, "2026-10-21");
    assert.equal(att.quiet.length, 1);
    assert.equal(att.quiet[0].days, 20);

    const month = thisMonth(store, "2026-10-21");
    assert.equal(month.sent, 1);
    assert.equal(month.activities, 0);
  });

  it("treats invitations as scheduled upcoming events and falls back report subtitle to profile headline", () => {
    assert.equal(eventInfo.invitation.scheduled, true);
    const store = emptyStore("en");
    store.profile.name = "Alex Example";
    store.profile.headline = { en: "Product Designer", fr: "Designer produit" };
    store.applications.push({
      id: "a2",
      company: "Studio Example",
      position: "Designer",
      location: "Brussels",
      contact: "",
      kind: "offer",
      channel: "linkedin",
      lang: "en",
      offerUrl: "",
      reference: "",
      description: "",
      offer: null,
      status: "in_process",
      appliedOn: "2026-12-01",
      next: null,
      notes: "",
      events: [
        {
          id: "e1",
          date: "2026-12-10",
          time: "14:00",
          place: "Video",
          kind: "invitation",
          note: "Design review",
        },
      ],
      createdAt: "2026-12-01T10:00:00.000Z",
      updatedAt: "2026-12-01T10:00:00.000Z",
    });

    const att = attention(store, "2026-12-07");
    assert.equal(att.upcoming.length, 1);
    assert.equal(att.upcoming[0].date, "2026-12-10");

    const report = buildReport(store, "2026-11-01", "2026-12-31");
    assert.equal(report.name, "Alex Example");
    assert.ok(
      report.lines.includes(
        report.lang === "fr" ? "Designer produit" : "Product Designer",
      ),
    );
  });
});

describe("ai/privacy & ai/diff", () => {
  it("scrubs personal identifiers and restores placeholders locally", () => {
    const store = emptyStore("en");
    store.profile.name = "John Doe";
    store.profile.contact.email = "john@example.com";
    store.profile.contact.phone = "+32 470 12 34 56";
    store.profile.contact.location = { city: "Namur" };
    const scrubber = buildScrubber(store);
    const scrubbed = scrubber.scrub(
      "Contact John Doe at john@example.com or +32470123456.",
    );
    assert.equal(scrubbed.includes("John Doe"), false);
    assert.equal(scrubbed.includes("john@example.com"), false);
    assert.equal(scrubbed.includes("470123456"), false);

    assert.equal(
      restorePlaceholders("Best regards,\n{{name}} ({{city}})", store),
      "Best regards,\nJohn Doe (Namur)",
    );
  });

  it("strips e-mail and phone locally from pasted CV text without touching year ranges", () => {
    const res = stripCvContact(
      "John Doe\njohn@example.com · +32 470 12 34 56\n2021-2024 Acme",
    );
    assert.equal(res.extracted.email, "john@example.com");
    assert.equal(res.extracted.phone, "+32 470 12 34 56");
    assert.equal(res.removedCount, 2);
    assert.match(res.cleaned, /2021-2024 Acme/);
    assert.doesNotMatch(res.cleaned, /john@example\.com/);
  });

  it("extracts JSON from markdown fences and computes word diffs", () => {
    const parsed = extractJson('Here you go:\n```json\n{"ok":true}\n```');
    assert.deepEqual(parsed, { ok: true, value: { ok: true } });

    const diff = wordDiff("Hello world", "Hello brave world");
    assert.deepEqual(diff, [
      { kind: "same", text: "Hello " },
      { kind: "add", text: "brave " },
      { kind: "same", text: "world" },
    ]);
  });
});
