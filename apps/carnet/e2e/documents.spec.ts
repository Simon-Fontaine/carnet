/**
 * Documents: the print view, multi-page CVs and letters (on screen and in
 * the PDF Chrome makes), each document's colour, a name or a link changed
 * in the editor, and two tabs editing at once.
 */
import type { Locator, Page } from "@playwright/test";
import {
  draft,
  expect,
  readStore,
  settled,
  startDemo,
  test,
  writeStore,
} from "./fixtures";
import {
  geometry,
  layoutProblems,
  lengthen,
  longParagraphs,
  pagesOf,
} from "./pages";
import { readPdf } from "./pdf";

test.use({ serviceWorkers: "block" });

/** Opens a document (editor or print view) and returns its laid-out pages. */
async function open(page: Page, path: string) {
  await page.goto(path);
  await expect(page.locator(".paper").first()).toBeVisible();
  await settled(page);
  return geometry(page);
}

/** Prints the page to PDF, as Chrome's "Save as PDF" does, and reads it. */
async function printPdf(page: Page, name: string) {
  const path = test.info().outputPath(name);
  await page.pdf({ path, preferCSSPageSize: true });
  return readPdf(path);
}

test("print: a clean file name, and the report", async ({ page }) => {
  const demo = await startDemo(page);
  await page.goto(`/print/${draft(demo, "cv").id}`);
  // The page title becomes the PDF's file name: no spaces, no accents.
  await expect(page).toHaveTitle(/^[\w-]*Doe[\w-]*$/);
  await settled(page);
  await page.screenshot({ path: test.info().outputPath("print.png") });
  await page.goto("/report");
  await settled(page);
  await page.screenshot({ path: test.info().outputPath("report.png") });
});

test("pages: long CVs and letters break cleanly, on screen and in the PDF", async ({
  page,
}) => {
  const demo = await startDemo(page);
  // Shown only when a block is taller than a page.
  const tooLong = page.getByText("Un bloc est plus long qu'une page");

  await test.step("a CV that fits stays one page, unnumbered", async () => {
    const short = draft(demo, "cv");
    const g = await open(page, `/editor/${short.id}`);
    await expect(tooLong).toBeHidden();
    expect(g.sheets).toHaveLength(1);
    expect(g.labels, "no page numbers").toEqual([]);
    await open(page, `/print/${short.id}`);
    const pdf = await printPdf(page, "short-cv.pdf");
    expect(pdf, "one page, no blank page after it").toHaveLength(1);
  });

  // The demo made long: every entry of the profile three times, on the CV.
  const long = lengthen(demo, 2);
  const cv = draft(long, "cv");
  cv.sections = cv.sections.map((s) => ({
    ...s,
    on: true,
    entries: undefined,
  }));
  const letter = draft(long, "letter");
  letter.paragraphs = longParagraphs(9);
  await writeStore(page, long);

  const g = await open(page, `/editor/${cv.id}`);
  const n = g.sheets.length;

  await test.step("a long CV: numbered sheets, no block cut", async () => {
    expect(n).toBeGreaterThanOrEqual(2);
    await expect(tooLong).toBeHidden();
    expect(g.labels).toEqual(
      Array.from({ length: n }, (_, i) => `Page ${i + 1} / ${n}`),
    );
    expect(layoutProblems(g)).toEqual([]);
    await page
      .locator(".paper [data-break]")
      .first()
      .evaluate((el) => el.scrollIntoView({ block: "center" }));
    await page.screenshot({ path: test.info().outputPath("long-cv.png") });
  });

  await test.step("typing pushes a block that no longer fits, whole", async () => {
    const last = g.units.filter((u) => u.page === 0 && !u.keep).at(-1);
    if (!last) throw new Error("Nothing on the first page.");
    await page
      .locator(`.paper [data-block="${last.block}"] [contenteditable]`)
      .last()
      .click();
    await page.keyboard.press("End");
    await page.keyboard.type(
      " Une phrase de plus pour allonger ce bloc.".repeat(6),
      { delay: 1 },
    );
    await settled(page);
    const grown = await geometry(page);
    expect(grown.units.find((u) => u.block === last.block)?.page).toBe(1);
    expect(layoutProblems(grown)).toEqual([]);

    await page.locator("body").click({ position: { x: 5, y: 300 } });
    await page.keyboard.press("Control+z");
    await settled(page);
    expect(pagesOf(await geometry(page)), "undo: the pages as before").toBe(
      pagesOf(g),
    );
  });

  await test.step("the print view and the PDF break where the editor does", async () => {
    const printed = await open(page, `/print/${cv.id}`);
    expect(printed.sheets).toHaveLength(n);
    expect(pagesOf(printed)).toBe(pagesOf(g));
    const pdf = await printPdf(page, "long-cv.pdf");
    expect(pdf).toHaveLength(n);
    for (const [i, p] of pdf.entries()) {
      expect(p.lines, `page ${i + 1} has text`).toBeGreaterThan(0);
      // Text starts at the sheet's top margin and stays out of the bottom one.
      if (i > 0) {
        expect(p.firstMm, `page ${i + 1}: first line`).toBeGreaterThan(10);
        expect(p.firstMm, `page ${i + 1}: first line`).toBeLessThan(16);
      }
      expect(p.lastMm, `page ${i + 1}: last line`).toBeLessThan(290.7);
    }
  });

  await test.step("a long letter: whole paragraphs, the same pages in the PDF", async () => {
    const pages = await open(page, `/editor/${letter.id}`);
    expect(pages.sheets.length).toBeGreaterThanOrEqual(2);
    expect(layoutProblems(pages)).toEqual([]);
    await open(page, `/print/${letter.id}`);
    expect(await printPdf(page, "long-letter.pdf")).toHaveLength(
      pages.sheets.length,
    );
  });
});

test("colours: favourites, a default, each document its own", async ({
  page,
}) => {
  const demo = await startDemo(page);
  const before = new Map(demo.documents.map((d) => [d.id, d.accent]));
  for (const d of demo.documents) expect(d.accent).toMatch(/^#[0-9a-f]{6}$/);
  const settings = async () => (await readStore(page)).settings;
  const accentOf = async (id: string) =>
    (await readStore(page)).documents.find((d) => d.id === id)?.accent;

  await test.step("Réglages: the default for new documents", async () => {
    await page.goto("/settings");
    const card = page.locator("section").filter({
      has: page.getByRole("heading", { name: "Couleurs des documents" }),
    });
    const group = card.getByRole("radiogroup", { name: "Couleur par défaut" });
    await group.getByRole("radio", { name: "Bordeaux" }).click();
    await expect
      .poll(async () => (await settings()).defaultAccent)
      .toBe("#8c2f39");
    const { documents } = await readStore(page);
    expect(
      documents.map((d) => d.accent),
      "existing documents keep theirs",
    ).toEqual(documents.map((d) => before.get(d.id)));
    await card.screenshot({ path: test.info().outputPath("settings.png") });

    await group.getByLabel("Autre couleur").fill("#225577");
    await expect
      .poll(async () => (await settings()).accents)
      .toContain("#225577");
    await expect
      .poll(async () => (await settings()).defaultAccent)
      .toBe("#225577");
    await group.getByRole("radio", { name: "#225577" }).hover();
    await card
      .getByRole("button", { name: "Retirer #225577 des favoris" })
      .click();
    await expect.poll(async () => (await settings()).accents).toHaveLength(6);
    expect((await settings()).accents).not.toContain("#225577");

    await group.getByRole("radio", { name: "Bordeaux" }).click();
    await expect
      .poll(async () => (await settings()).defaultAccent)
      .toBe("#8c2f39");

    await group.getByLabel("Autre couleur").fill("#f5e050");
    await expect(
      card.getByText("Trop claire pour être lue sur du blanc"),
    ).toBeVisible();
    expect((await settings()).accents).not.toContain("#f5e050");
  });

  const cv = draft(demo, "cv");
  const other = demo.documents.find((d) => d.kind === "cv" && d.id !== cv.id);
  if (!other) throw new Error("The demo has a single CV.");

  await test.step("the editor: this document's colour, with undo", async () => {
    await page.goto(`/editor/${cv.id}`);
    await expect(page.locator(".paper").first()).toBeVisible();
    const toggle = page.getByRole("button", { name: "Contenu", exact: true });
    if ((await toggle.getAttribute("aria-pressed")) !== "true")
      await toggle.click();
    const panel = page.locator("aside").filter({
      has: page.getByRole("heading", { name: "Contenu", exact: true }),
    });
    const colours = panel.getByRole("radiogroup", {
      name: "Couleur du document",
    });
    await colours.getByRole("radio", { name: "Vert", exact: true }).click();
    await expect(
      page.locator(".paper .paper-name").first(),
      "the name takes the colour",
    ).toHaveCSS("color", "rgb(47, 107, 79)");
    await expect.poll(() => accentOf(cv.id)).toBe("#2f6b4f");
    expect(await accentOf(other.id), "only this document").toBe(other.accent);
    await page.keyboard.press("Control+z");
    await expect.poll(() => accentOf(cv.id)).toBe(cv.accent);

    await colours.getByLabel("Autre couleur").fill("#7a3e10");
    await expect.poll(() => accentOf(cv.id)).toBe("#7a3e10");
    await panel.screenshot({ path: test.info().outputPath("editor.png") });
    await panel.getByRole("button", { name: "Ajouter aux favoris" }).click();
    await expect
      .poll(async () => (await settings()).accents)
      .toContain("#7a3e10");
  });

  await test.step("a new document starts with the default", async () => {
    await page.goto("/documents");
    await page.getByRole("button", { name: "Nouvelle lettre" }).click();
    await page
      .getByRole("button", { name: /^Lettre vierge/ })
      .first()
      .click();
    await expect(page).toHaveURL(/\/editor\//);
    await expect
      .poll(async () => {
        const { documents } = await readStore(page);
        return documents.find((d) => !before.has(d.id))?.accent;
      })
      .toBe("#8c2f39");
  });
});

test("editor: a new name and a link survive the next save", async ({
  page,
}) => {
  const demo = await startDemo(page);
  const cv = demo.documents.find(
    (d) => d.kind === "cv" && !d.sentAt && !d.applicationId,
  );
  if (!cv) throw new Error("No CV template in the data.");
  const application = demo.applications[0];
  const stored = async () =>
    (await readStore(page)).documents.find((d) => d.id === cv.id);
  // Typing in the page saves the editor's copy of the document 400 ms later.
  const typeAndSave = async () => {
    const saved = (await stored())?.updatedAt;
    await page.locator(".paper [contenteditable]").nth(2).click();
    await page.keyboard.press("End");
    await page.keyboard.type(" x");
    await expect.poll(async () => (await stored())?.updatedAt).not.toBe(saved);
  };
  await open(page, `/editor/${cv.id}`);

  const name = page.getByRole("textbox", { name: "Nom du document" });
  await name.fill("CV renommé");
  await name.press("Enter");
  await expect(page).toHaveTitle("CV renommé · Carnet");
  await typeAndSave();
  expect((await stored())?.title).toBe("CV renommé");

  await page.getByRole("button", { name: "Plus d'actions" }).click();
  await page.getByRole("button", { name: "Lier à une candidature" }).click();
  await page.locator("dialog[open] select").selectOption(application.id);
  await page
    .locator("dialog[open]")
    .getByRole("button", { name: "Enregistrer" })
    .click();
  await expect(page.locator("header a").first()).toHaveText(
    application.company,
  );
  await typeAndSave();
  expect(await stored()).toMatchObject({
    title: "CV renommé",
    applicationId: application.id,
  });
});

test("two tabs: each shows the other's edits, neither writes over them", async ({
  page,
  context,
}) => {
  const demo = await startDemo(page);
  const cv = draft(demo, "cv");
  const letter = draft(demo, "letter");
  const saved = async (id: string) =>
    JSON.stringify((await readStore(page)).documents.find((d) => d.id === id));
  /** Types at the end of a text, and waits until the document is saved. */
  const type = async (field: Locator, id: string, text: string) => {
    await field.click();
    await field.page().keyboard.press("Control+End");
    await field.page().keyboard.type(text);
    await expect.poll(() => saved(id)).toContain(text.trim());
  };
  const cvText = (tab: Page) => tab.locator(".paper [contenteditable]").nth(2);
  const other = await context.newPage();

  await test.step("the same document in both: each shows the other's text", async () => {
    await open(page, `/editor/${cv.id}`);
    await open(other, `/editor/${cv.id}`);
    await type(cvText(page), cv.id, " alpha");
    await expect(cvText(other)).toContainText("alpha");
    await type(cvText(other), cv.id, " beta");
    await expect(cvText(page)).toContainText("alpha beta");
  });

  await test.step("a tab that missed a save doesn't write over it", async () => {
    const late = await context.newPage();
    // It hears no other tab, like a tab asleep: what it holds gets older
    // than what is saved.
    await late.addInitScript(() => {
      const Native = window.BroadcastChannel;
      window.BroadcastChannel = class extends Native {
        constructor(name: string) {
          super(name);
          this.addEventListener("message", (event) =>
            event.stopImmediatePropagation(),
          );
        }
      };
    });
    await open(late, `/editor/${letter.id}`);
    await type(cvText(page), cv.id, " gamma");
    const paragraph = late.locator(".paper [contenteditable]", {
      hasText: letter.paragraphs[0].text.slice(0, 40),
    });
    await type(paragraph, letter.id, " delta");
    expect(await saved(cv.id)).toContain("alpha beta gamma");
    await expect(cvText(other)).toContainText("alpha beta gamma");
  });
});

test("multilingual: Dutch document labels and profile language addition", async ({
  page,
}) => {
  const demo = await startDemo(page);
  await page.goto("/profile");
  await settled(page);
  await page.getByRole("button", { name: "Ajouter une langue" }).click();
  await page.getByRole("button", { name: /^nl\s+Néerlandais/i }).click();
  await expect
    .poll(async () => (await readStore(page)).profile.languages)
    .toContain("nl");

  const cv = draft(demo, "cv");
  await open(page, `/editor/${cv.id}`);
  await page.getByRole("button", { name: "Langue du document" }).click();
  await page.getByRole("button", { name: /Néerlandais/ }).click();
  await expect
    .poll(
      async () =>
        (await readStore(page)).documents.find((d) => d.id === cv.id)?.lang,
    )
    .toBe("nl");
  await expect(page.locator(".paper[lang='nl']").first()).toBeVisible();
});
