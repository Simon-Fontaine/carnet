import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { cn } from "../src/cn.ts";
import {
  bulletKey,
  cvEdit,
  DEFAULT_ACCENT,
  defaultLayout,
  resolveCv,
} from "../src/cv.ts";
import {
  displayUrl,
  formatPeriod,
  formatPlace,
  isSafeLink,
  letterDate,
} from "../src/format.ts";
import { resolveLetter } from "../src/letter.ts";
import {
  ascii,
  attachmentFileName,
  cvFileName,
  extensionOf,
  letterFileName,
  reportFileName,
  shortOrganisation,
} from "../src/names.ts";
import {
  emptyProfile,
  PROFILE_FORMAT,
  PROFILE_VERSION,
  type Profile,
  parseProfile,
} from "../src/profile.ts";
import { frenchSpacing, NBSP, tr, typeset, withLang } from "../src/text.ts";

describe("@carnet/core/cn", () => {
  it("joins truthy class names and skips falsy values", () => {
    assert.equal(cn("a", false, null, undefined, "", "b"), "a b");
    assert.equal(cn(false, undefined), "");
  });
});

describe("@carnet/core/text", () => {
  it("resolves multilingual text with fallbacks", () => {
    const t = { fr: "Projets", en: "Projects" };
    assert.equal(tr(t, "fr"), "Projets");
    assert.equal(tr(t, "en"), "Projects");
    assert.equal(tr(t, "nl", ["en"]), "Projects");
    assert.equal(tr(t, "de"), "Projets");
    assert.equal(tr("Java", "en"), "Java");
    assert.equal(tr(undefined, "en"), "");
  });

  it("applies French no-break spacing without mangling URLs or times", () => {
    assert.equal(
      frenchSpacing("Bonjour : « test » ! 14:30 https://example.com"),
      `Bonjour${NBSP}: «${NBSP}test${NBSP}»${NBSP}! 14:30 https://example.com`,
    );
    assert.equal(typeset("A : B", "fr-BE"), `A${NBSP}: B`);
    assert.equal(typeset("A : B", "en"), "A : B");
  });

  it("preserves sibling languages in withLang", () => {
    assert.deepEqual(withLang("React", "en", "React.js", ["fr", "en"]), {
      fr: "React",
      en: "React.js",
    });
    assert.equal(withLang("React", "en", "React", ["fr", "en"]), "React");
  });
});

describe("@carnet/core/format", () => {
  it("formats periods, places, URLs, and letter dates", () => {
    assert.equal(
      formatPeriod({ start: "2024-02", end: "present" }, "en", "Present"),
      "02/2024 – Present",
    );
    assert.equal(
      formatPlace(
        { city: "Namur", country: { fr: "Belgique", en: "Belgium" } },
        "en",
      ),
      "Namur, Belgium",
    );
    assert.equal(displayUrl("https://www.example.com/"), "example.com");
    assert.equal(letterDate("2026-12-01", "fr"), "1er décembre 2026");
    assert.equal(letterDate("2026-12-01", "en"), "December 1, 2026");
    assert.equal(letterDate("~2026-12", "en"), "December 2026");
  });

  it("accepts only safe link schemes", () => {
    assert.equal(isSafeLink("https://example.com"), true);
    assert.equal(isSafeLink("http://example.com/a"), true);
    assert.equal(isSafeLink("mailto:john@example.com"), true);
    assert.equal(isSafeLink("tel:+32470000000"), true);
    assert.equal(isSafeLink("javascript:alert(1)"), false);
    assert.equal(isSafeLink("data:text/html,hi"), false);
  });
});

describe("@carnet/core/names", () => {
  it("produces predictable ASCII file names", () => {
    assert.equal(ascii("Évaluation de stage"), "Evaluation_de_stage");
    assert.equal(
      shortOrganisation("Association Européenne de Soutien aux Jeunes asbl"),
      "Association_Europeenne",
    );
    assert.equal(cvFileName("John Doe", "fr"), "John_Doe_CV_FR.pdf");
    assert.equal(
      letterFileName("John Doe", "en", "Acme SA"),
      "John_Doe_Cover_Letter_Acme.pdf",
    );
    assert.equal(
      attachmentFileName("John Doe", "Diplôme", ".PDF"),
      "John_Doe_Diplome.pdf",
    );
    assert.equal(
      reportFileName("John Doe", "Relevé", "2026-08-01", "2026-12-01", "xlsx"),
      "John_Doe_Releve_2026-08-01_2026-12-01.xlsx",
    );
    assert.equal(extensionOf("File.PDF"), ".pdf");
  });
});

describe("@carnet/core/profile & cv & letter", () => {
  it("validates profiles and flags future versions or unknown keys", () => {
    const profile = emptyProfile("en");
    profile.name = "John Doe";
    profile.headline = { en: "Developer" };
    const ok = parseProfile(profile, "en");
    assert.equal(ok.ok, true);

    const newer = parseProfile(
      { ...profile, version: PROFILE_VERSION + 1 },
      "en",
    );
    assert.equal(newer.ok, false);
    if (!newer.ok) assert.equal(newer.newerVersion, PROFILE_VERSION + 1);

    const extra = parseProfile({ ...profile, unexpected: true }, "en");
    assert.equal(extra.ok, false);
  });

  it("resolves CV overrides, local bullets, and letters cleanly", () => {
    const profile: Profile = {
      format: PROFILE_FORMAT,
      version: PROFILE_VERSION,
      languages: ["en"],
      name: "John Doe",
      headline: { en: "Engineer" },
      contact: { email: "john@example.com", phone: "+32 470 00 00 00" },
      sections: [
        {
          id: "exp",
          kind: "entries",
          title: { en: "Experience" },
          entries: [
            {
              id: "e1",
              title: { en: "Developer" },
              subtitle: { en: "Acme" },
              highlights: [{ id: "h1", text: { en: "Built APIs" } }],
            },
          ],
        },
      ],
    };

    const baseDoc = defaultLayout(profile);
    const edited = cvEdit.setText(
      cvEdit.addBullet(
        baseDoc,
        profile,
        "exp",
        "e1",
        "en",
        "x-1",
        "h1",
        "Led QA",
      ),
      bulletKey("exp", "e1", "h1"),
      "en",
      "Built fast APIs",
      "Built APIs",
      false,
    );

    const view = resolveCv(edited, profile, "en", {
      photo: false,
      accent: DEFAULT_ACCENT,
    });
    assert.equal(
      view.header.lines.flat().some((c) => c.label.includes("470")),
      false,
    );
    const exp = view.sections.find((s) => s.id === "exp");
    assert.equal(exp?.kind, "entries");
    if (exp?.kind === "entries") {
      assert.deepEqual(
        exp.entries[0].bullets.map((b) => b.text.value),
        ["Built fast APIs", "Led QA"],
      );
      assert.equal(exp.entries[0].bullets[0].text.adapted, true);
    }

    const letter = resolveLetter(
      {
        lang: "en",
        headline: {},
        recipient: "Acme",
        place: "Namur",
        date: "2026-12-06",
        subject: "Application",
        greeting: "Hello,",
        paragraphs: [{ id: "p1", text: "Body." }],
        closing: "Kind regards,",
        signature: "",
      },
      profile,
      { phone: profile.contact.phone, accent: DEFAULT_ACCENT },
    );
    assert.equal(letter.placeDate, "Namur, December 6, 2026");
    assert.equal(letter.signature, "John Doe");
  });
});
