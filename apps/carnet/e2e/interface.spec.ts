/**
 * The interface itself: floating panels, fields that keep their size, the
 * phone layout, the tablet sidebar, and offline use once visited.
 */
import type { Locator, Page } from "@playwright/test";
import {
  dismissConsent,
  draft,
  expect,
  settled,
  startDemo,
  test,
  writeStore,
} from "./fixtures";
import { focusCheck } from "./focus";

test.use({ serviceWorkers: "block" });

/**
 * The panel opens against its anchor: under it, or over it when there is no
 * room below; and inside the window.
 */
async function expectAnchored(page: Page, panel: Locator, anchor: Locator) {
  await expect
    .poll(
      async () => {
        const [p, a] = await Promise.all([
          panel.boundingBox(),
          anchor.boundingBox(),
        ]);
        if (!p || !a) return Number.POSITIVE_INFINITY;
        return Math.min(
          Math.abs(p.y - (a.y + a.height)),
          Math.abs(a.y - (p.y + p.height)),
        );
      },
      { message: "gap between the panel and its anchor" },
    )
    .toBeLessThan(16);
  const p = await panel.boundingBox();
  expect(p?.x).toBeGreaterThanOrEqual(0);
  expect((p?.x ?? 0) + (p?.width ?? 0)).toBeLessThanOrEqual(
    page.viewportSize()?.width ?? 0,
  );
}

test("floating panels: menus, entry details, nested pickers", async ({
  page,
}) => {
  const demo = await startDemo(page);
  const open = page.locator("[popover]:popover-open");

  await test.step("a menu: mouse, Escape, keyboard, click outside", async () => {
    await page.goto("/documents");
    const trigger = page.getByRole("button", { name: /^Actions : / }).first();
    await trigger.click();
    await expect(open.first()).toBeVisible();
    await expectAnchored(page, open.first(), trigger);
    await page.keyboard.press("Escape");
    await expect(open).toHaveCount(0);

    // From the keyboard, the menu opens on its first item; arrows move.
    await trigger.focus();
    await page.keyboard.press("Enter");
    const focused = open.locator(":focus");
    await expect(focused).toBeVisible();
    const first = await focused.textContent();
    await page.keyboard.press("ArrowDown");
    await expect(focused).toBeVisible();
    await expect(focused).not.toHaveText(first ?? "");

    await page.mouse.click(700, 120);
    await expect(open).toHaveCount(0);
  });

  await test.step("entry details, with a month picker inside", async () => {
    await page.goto(`/editor/${draft(demo, "cv").id}`);
    await expect(page.locator(".paper").first()).toBeVisible();
    await settled(page);
    // The entry's bar shows on hover, as for a person.
    const entry = (i: number) => page.locator(".paper .paper-entry").nth(i);
    const details = (i: number) =>
      entry(i).getByRole("button", { name: "Détails" });
    const panel = page.getByRole("dialog", { name: "Détails de l'élément" });
    await entry(0).hover();
    await details(0).click();
    await expect(panel).toBeVisible();
    await expectAnchored(page, panel, details(0));

    await panel.locator("button[aria-haspopup=dialog]").first().click();
    const months = page.getByRole("dialog", {
      name: "Choisir un mois ou une année",
    });
    await expect(months).toBeVisible();
    await expect(panel, "the details stay open").toBeVisible();
    await page.keyboard.press("Escape");
    await expect(months, "Escape closes the innermost panel").toBeHidden();
    await expect(panel).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(panel).toBeHidden();

    await entry(0).hover();
    await details(0).click();
    await expect(panel).toBeVisible();
    await entry(1).hover();
    await details(1).click();
    await expect(panel, "one panel, moved to the other entry").toHaveCount(1);
    await expect(panel).toBeVisible();
    await expectAnchored(page, panel, details(1));
    await page.screenshot({
      path: test.info().outputPath("entry-details.png"),
    });
    await page.mouse.click(1300, 860);
    await expect(panel, "a click outside closes it").toBeHidden();
  });

  await test.step("the letter's place and date, with a calendar", async () => {
    await page.goto(`/editor/${draft(demo, "letter").id}`);
    await expect(page.locator(".paper").first()).toBeVisible();
    await settled(page);
    await page.locator(".paper-letter button").first().click();
    const dialog = page.getByRole("dialog", {
      name: "Lieu et date de la lettre",
    });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByLabel("Lieu", { exact: true })).toBeFocused();
    await dialog
      .getByRole("button", { name: "Choisir dans le calendrier" })
      .click();
    const calendar = page.getByRole("dialog", { name: "Calendrier" });
    await expect(calendar).toBeVisible();
    await calendar.getByRole("button", { name: "Aujourd'hui" }).click();
    await expect(calendar, "picking a day closes the calendar").toBeHidden();
    await expect(dialog, "and only the calendar").toBeVisible();
    await page.screenshot({ path: test.info().outputPath("letter-date.png") });
  });

  await test.step("toasts render in the browser top layer above open dialogs", async () => {
    await page.goto("/welcome");
    await settled(page);
    await page
      .getByRole("button", { name: /Importer mon CV existant/ })
      .click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await dialog
      .getByLabel("Texte de votre CV")
      .fill(
        "Alex Exemple — Comptable\nalex@example.org · +32 470 12 34 56\nExpérience en comptabilité générale et clôtures mensuelles depuis 2020.",
      );
    await dialog
      .getByRole("button", { name: "Retirer e-mail et téléphone" })
      .click();
    const toast = page.locator('[popover="manual"]:popover-open');
    await expect(toast).toBeVisible();
    await expect(toast).toContainText("E-mail et téléphone retirés");
  });
});

test("fields keep their size when focused or edited", async ({ page }) => {
  const demo = await startDemo(page);
  const sent = demo.applications.find((a) => a.status !== "preparing");
  if (!sent) throw new Error("The demo has no application sent.");
  const screens: [string, string, (() => Promise<void>)?][] = [
    ["application", `/applications/${sent.id}`],
    [
      "activities",
      "/activities",
      () =>
        page.locator("main li > button[aria-expanded=false]").first().click(),
    ],
    ["profile", "/profile"],
    ["report", "/report"],
    ["settings", "/settings"],
    ["CV editor", `/editor/${draft(demo, "cv").id}`],
    ["letter editor", `/editor/${draft(demo, "letter").id}`],
    [
      "new application",
      "/applications",
      () =>
        page
          .getByRole("button", { name: "Nouvelle candidature" })
          .first()
          .click(),
    ],
  ];
  let fields = 0;
  for (const [name, path, setup] of screens) {
    await test.step(name, async () => {
      await page.goto(path);
      await settled(page);
      if (setup) {
        await setup();
        await settled(page);
      }
      const { count, findings } = await page.evaluate(focusCheck);
      fields += count;
      expect.soft(findings, `${name}: ${count} fields, none moves`).toEqual([]);
    });
  }
  expect(fields, "fields tried").toBeGreaterThan(80);
});

test.describe("phone", () => {
  test.use({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });

  test("tracking fits the screen; the editor is a preview", async ({
    page,
  }) => {
    const demo = await startDemo(page);
    const app = demo.applications[0];
    const paths: [string, string][] = [
      ["today", "/"],
      ["applications", "/applications"],
      ...(app
        ? ([["application", `/applications/${app.id}`]] as [string, string][])
        : []),
      ["activities", "/activities"],
      ["profile", "/profile"],
      ["report", "/report"],
      ["settings", "/settings"],
    ];

    for (const theme of ["light", "dark"] as const) {
      await page.evaluate((next) => {
        localStorage.setItem("carnet-theme", next);
      }, theme);
      for (const [name, path] of paths) {
        await page.goto(path);
        await settled(page);
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth - window.innerWidth,
        );
        expect
          .soft(overflow, `no sideways scrolling on ${path} (${theme})`)
          .toBeLessThanOrEqual(1);
        if (name === "activities" && theme === "light") {
          const addBtn = page.getByRole("button", {
            name: "Nouvelle démarche",
          });
          await expect(addBtn).toBeVisible();
          const firstRow = page.locator("main li > button").first();
          const box = await firstRow.boundingBox();
          expect(
            box?.y ?? Number.POSITIVE_INFINITY,
            "first activity visible above the fold on phone",
          ).toBeLessThan(844);
          await addBtn.click();
          await expect(
            page.getByRole("textbox", { name: "Démarche" }),
          ).toBeVisible();
          await page
            .locator("main form")
            .getByRole("button", { name: "Fermer" })
            .click();
          await expect(addBtn).toBeVisible();
        }
        if (name === "application" && theme === "light") {
          const notes = page.locator("section").filter({
            has: page.getByRole("heading", { name: "Notes", exact: true }),
          });
          const timeline = page.locator("section").filter({
            has: page.getByRole("heading", { name: "Suivi", exact: true }),
          });
          const notesBox = await notes.boundingBox();
          const timelineBox = await timeline.boundingBox();
          expect(
            notesBox?.y ?? Number.POSITIVE_INFINITY,
            "Notes sits above Timeline on phone",
          ).toBeLessThan(timelineBox?.y ?? 0);
          await expect(page.getByRole("separator")).toHaveCount(0);
        }
        if (
          [
            "today",
            "applications",
            "activities",
            "application",
            "settings",
          ].includes(name)
        ) {
          await page.screenshot({
            path: test.info().outputPath(`phone-${theme}-${name}.png`),
          });
        }
      }
    }

    await page.evaluate(() => localStorage.setItem("carnet-theme", "light"));
    await page.goto(`/editor/${draft(demo, "cv").id}`);
    await settled(page);
    await expect(page.locator(".paper").first()).toBeVisible();
    await expect(page.getByRole("button", { name: "PDF" })).toBeVisible();
    expect(
      await page.locator("[contenteditable]").count(),
      "editing enabled on phone",
    ).toBeGreaterThan(0);
    await expect(
      page.getByRole("button", { name: /Ajouter une section/ }),
    ).toBeVisible();
    const editorOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect
      .soft(editorOverflow, "no sideways scrolling in mobile editor")
      .toBeLessThanOrEqual(1);
    await page.screenshot({
      path: test.info().outputPath("phone-light-editor.png"),
    });

    // Open Offer context drawer on phone and verify dark mode too
    await page.getByRole("button", { name: "Annonce", exact: true }).click();
    await expect(page.locator('aside[aria-label="Annonce"]')).toBeVisible();
    await page.screenshot({
      path: test.info().outputPath("phone-light-editor-offer.png"),
    });
    await page
      .locator('aside[aria-label="Annonce"]')
      .getByRole("button", { name: "Fermer" })
      .click();

    await page.evaluate(() => localStorage.setItem("carnet-theme", "dark"));
    await page.reload();
    await settled(page);
    await page.screenshot({
      path: test.info().outputPath("phone-dark-editor.png"),
    });
  });
});

test.describe("desktop light and dark", () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test("theme sync, docked assistant at 1280px, and swatch keyboard nav", async ({
    page,
  }) => {
    const demo = await startDemo(page);
    const themeColor = () =>
      page.locator('meta[name="theme-color"]').first().getAttribute("content");

    // Light mode default + theme-color sync
    await page.getByRole("radio", { name: "Clair" }).click();
    await expect.poll(themeColor).toBe("#fbf9f5");

    // Assistant docks side-by-side at 1280px (xl)
    await page.getByRole("button", { name: "Assistant", exact: true }).click();
    const panel = page.locator('aside[aria-label="Assistant"]');
    await expect(panel).toBeVisible();
    await expect(panel.getByRole("button", { name: "Fermer" })).toBeVisible();
    await expect
      .poll(() => panel.evaluate((el) => getComputedStyle(el).position))
      .toBe("sticky");
    await page.screenshot({
      path: test.info().outputPath("desktop-light-today-docked.png"),
    });
    await panel.getByRole("button", { name: "Fermer" }).click();

    // AccentPicker arrow-key radio navigation in Settings
    await page.goto("/settings");
    await settled(page);
    const group = page.getByRole("radiogroup", {
      name: "Couleur par défaut",
    });
    const checkedBefore = group.locator('[role="radio"][aria-checked="true"]');
    const beforeName = await checkedBefore.getAttribute("aria-label");
    await checkedBefore.focus();
    await page.keyboard.press("ArrowRight");
    const checkedAfter = group.locator('[role="radio"][aria-checked="true"]');
    await expect(checkedAfter).toBeFocused();
    expect(await checkedAfter.getAttribute("aria-label")).not.toBe(beforeName);

    // Dark mode toggle + theme-color sync + visual captures
    await page.getByRole("radio", { name: "Sombre" }).first().click();
    await expect.poll(themeColor).toBe("#161311");
    await expect(page.locator("html")).toHaveClass(/\bdark\b/);

    for (const [name, path] of [
      ["today", "/"],
      ["applications", "/applications"],
      ["activities", "/activities"],
      ["editor", `/editor/${draft(demo, "cv").id}`],
    ] as const) {
      await page.goto(path);
      await settled(page);
      await page.screenshot({
        path: test.info().outputPath(`desktop-dark-${name}.png`),
      });
    }

    // Light mode captures for side-by-side comparison
    await page.goto("/");
    await settled(page);
    await page.getByRole("radio", { name: "Clair" }).first().click();
    await expect.poll(themeColor).toBe("#fbf9f5");
    for (const [name, path] of [
      ["applications", "/applications"],
      ["activities", "/activities"],
      ["editor", `/editor/${draft(demo, "cv").id}`],
    ] as const) {
      await page.goto(path);
      await settled(page);
      await page.screenshot({
        path: test.info().outputPath(`desktop-light-${name}.png`),
      });
    }
  });

  test("Phase 4 UX flows: editor switcher & offer panel, Quick-Jump, URL filters, search, sidebar info, multi-open profile", async ({
    page,
  }) => {
    const demo = await startDemo(page);

    await test.step("compact sidebar info popover", async () => {
      await page
        .getByRole("button", { name: "À propos et confidentialité" })
        .click();
      const popover = page.locator("[popover]:popover-open");
      await expect(popover).toBeVisible();
      await expect(
        popover.getByRole("link", { name: "À propos de Carnet" }),
      ).toBeVisible();
      await expect(
        popover.getByRole("link", { name: "Confidentialité" }),
      ).toBeVisible();
      await page.screenshot({
        path: test.info().outputPath("desktop-light-sidebar-info.png"),
        animations: "disabled",
      });
      await page.keyboard.press("Escape");
      await expect(popover).toHaveCount(0);
    });

    await test.step("Ctrl+K Quick-Jump palette (accent-insensitive search)", async () => {
      await page.keyboard.press("Control+k");
      const dialog = page.getByRole("dialog", { name: "Accès rapide" });
      await expect(dialog).toBeVisible();
      await dialog.getByRole("combobox").fill("neolis");
      await expect(
        dialog.getByRole("option", { name: /^Agence Néolis/ }),
      ).toBeVisible();
      await page.screenshot({
        path: test.info().outputPath("desktop-light-quick-jump.png"),
        animations: "disabled",
      });
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(/\/applications\//);
    });

    await test.step("URL-synced /applications filters survive back navigation", async () => {
      await page.goto("/applications");
      await settled(page);
      await page.getByRole("radio", { name: /Toutes/ }).click();
      await page.getByRole("searchbox", { name: "Rechercher" }).fill("Néolis");
      await expect(page).toHaveURL(/tab=all/);
      await expect(page).toHaveURL(/q=N/);
      await page.getByRole("link", { name: /Agence Néolis/ }).click();
      await expect(page).toHaveURL(/\/applications\//);
      await page.goBack();
      await settled(page);
      await expect(page).toHaveURL(/tab=all/);
      await expect(
        page.getByRole("searchbox", { name: "Rechercher" }),
      ).toHaveValue("Néolis");
    });

    await test.step("search on /documents and /activities", async () => {
      await page.goto("/documents");
      await settled(page);
      const docSearch = page.getByRole("searchbox", { name: "Rechercher…" });
      await docSearch.fill("zzznomatch");
      await expect(page.getByText(/Rien pour/)).toBeVisible();
      await docSearch.fill("");

      await page.goto("/activities");
      await settled(page);
      const actSearch = page.getByRole("searchbox", { name: "Rechercher…" });
      await actSearch.fill("Namur");
      await expect(
        page.getByText("Salon de l'emploi", { exact: true }),
      ).toBeVisible();
      await actSearch.fill("");
    });

    await test.step("in-editor CV | Letter switcher, Offer panel, and page-fit badge", async () => {
      const cv = draft(demo, "cv");
      await page.goto(`/editor/${cv.id}`);
      await settled(page);
      const header = page.locator("header").first();
      await expect(header.getByText("1 page")).toBeVisible();
      await header
        .getByRole("button", { name: "Annonce", exact: true })
        .click();
      const offerAside = page.locator('aside[aria-label="Annonce"]');
      await expect(offerAside).toBeVisible();
      await page.screenshot({
        path: test.info().outputPath("desktop-light-editor-offer.png"),
      });
      // Switch directly to the linked Letter
      const switcher = header.getByRole("group", {
        name: "Changer de document",
      });
      await switcher.getByRole("button", { name: "Lettre" }).click();
      await settled(page);
      await expect(page.locator(".paper-letter").first()).toBeVisible();
    });

    await test.step("profile multi-open cards and row-by-row skill items", async () => {
      await page.goto("/profile");
      await settled(page);
      const cards = page.locator(
        "#s-experience [data-item] button[aria-expanded]",
      );
      await cards.nth(0).click();
      await cards.nth(1).click();
      await expect(cards.nth(0)).toHaveAttribute("aria-expanded", "true");
      await expect(cards.nth(1)).toHaveAttribute("aria-expanded", "true");
    });
  });

  test("Settings redesign, Application Detail layout, and resizable/collapsible side panels", async ({
    page,
  }) => {
    const demo = await startDemo(page);

    await test.step("Settings: sticky nav, InfoPopover disclosure, single-provider AI form", async () => {
      await page.goto("/settings");
      await settled(page);
      await expect(
        page.getByRole("navigation", { name: "Sections des réglages" }),
      ).toBeVisible();
      // Click-triggered InfoPopover opens and closes cleanly with Escape.
      await page
        .getByRole("button", { name: "À propos du stockage local" })
        .click();
      const popover = page.locator("[popover]:popover-open");
      await expect(popover).toBeVisible();
      await expect(popover.getByText(/dans ce navigateur/)).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(popover).toHaveCount(0);

      await page.screenshot({
        path: test.info().outputPath("desktop-light-settings.png"),
        fullPage: true,
        animations: "disabled",
      });
      await page.getByRole("radio", { name: "Sombre" }).first().click();
      await expect(page.locator("html")).toHaveClass(/\bdark\b/);
      await page.screenshot({
        path: test.info().outputPath("desktop-dark-settings.png"),
        fullPage: true,
        animations: "disabled",
      });
      await page.getByRole("radio", { name: "Clair" }).first().click();
      await expect(page.locator("html")).not.toHaveClass(/\bdark\b/);
    });

    await test.step("Application Detail: Offer Summary & Notes prominent above the fold, collapsible summary", async () => {
      const target = demo.applications[0];
      const withOffer = {
        ...demo,
        applications: demo.applications.map((a) =>
          a.id === target.id
            ? {
                ...a,
                offer: {
                  missions: [
                    "Piloter la stratégie réseaux sociaux",
                    "Produire des contenus éditoriaux mensuels",
                    "Suivre les indicateurs de campagne",
                  ],
                  requirements: [
                    "Expérience en communication digitale",
                    "Maîtrise des outils d'analyse",
                    "Excellente rédaction en français",
                  ],
                  keywords: ["Réseaux sociaux", "Éditorial", "Analytics"],
                  contract: "CDI · Temps plein",
                  language: "Français",
                  source: "text" as const,
                  savedAt: new Date().toISOString(),
                },
              }
            : a,
        ),
      };
      await writeStore(page, withOffer);
      await page.goto(`/applications/${target.id}`);
      await settled(page);

      const rail = page.getByRole("complementary", {
        name: "Prochaine étape, résumé de l'offre et notes",
      });
      const offerCard = rail.locator("section").filter({
        has: page.getByRole("heading", {
          name: "Résumé de l'offre",
          exact: true,
        }),
      });
      const notesCard = rail.locator("section").filter({
        has: page.getByRole("heading", { name: "Notes", exact: true }),
      });
      const detailsCard = page.locator("section").filter({
        has: page.getByRole("heading", { name: "Détails", exact: true }),
      });
      await expect(offerCard).toBeVisible();
      await expect(notesCard).toBeVisible();
      await expect(detailsCard).toBeVisible();

      // Long offer summary (6 bullets) shows compact preview + expand/collapse toggle.
      const toggle = offerCard.getByRole("button", {
        name: /Afficher tout le résumé/,
      });
      await expect(toggle).toBeVisible();
      await toggle.click();
      await expect(
        offerCard.getByText("Excellente rédaction en français"),
      ).toBeVisible();
      await offerCard.getByRole("button", { name: "Réduire" }).click();
      await expect(toggle).toBeVisible();

      const offerBox = await offerCard.boundingBox();
      const notesBox = await notesCard.boundingBox();
      const detailsBox = await detailsCard.boundingBox();
      expect(offerBox?.x ?? 0).toBeGreaterThan(detailsBox?.x ?? 0);
      expect(notesBox?.x ?? 0).toBeGreaterThan(detailsBox?.x ?? 0);
      // Offer Summary and Notes stay prominent in the right rail, never buried below Details.
      expect(notesBox?.y ?? 9999).toBeLessThan(detailsBox?.y ?? 0);

      await page.screenshot({
        path: test.info().outputPath("desktop-light-application.png"),
        animations: "disabled",
      });
      await page.getByRole("radio", { name: "Sombre" }).first().click();
      await expect(page.locator("html")).toHaveClass(/\bdark\b/);
      await page.screenshot({
        path: test.info().outputPath("desktop-dark-application.png"),
        animations: "disabled",
      });
      await page.getByRole("radio", { name: "Clair" }).first().click();
      await expect(page.locator("html")).not.toHaveClass(/\bdark\b/);
    });

    await test.step("Main sidebar: keyboard resize, double-click reset, collapse & reload persistence", async () => {
      await page.goto("/");
      await settled(page);
      const sidebar = page.locator("aside").filter({
        has: page.getByRole("navigation", { name: "Navigation" }),
      });
      const handle = page.getByRole("separator", {
        name: "Redimensionner le menu latéral",
      });
      await expect(handle).toBeVisible();
      const initialW = (await sidebar.boundingBox())?.width ?? 0;
      expect(Math.round(initialW)).toBe(240);

      // Keyboard ArrowRight (+16px) and Shift+ArrowRight (+48px) => 304px.
      await handle.focus();
      await page.keyboard.press("ArrowRight");
      await page.keyboard.press("Shift+ArrowRight");
      await expect
        .poll(async () => Math.round((await sidebar.boundingBox())?.width ?? 0))
        .toBe(304);

      // Width persists across reload.
      await page.reload();
      await settled(page);
      await expect
        .poll(async () => Math.round((await sidebar.boundingBox())?.width ?? 0))
        .toBe(304);

      // Double-click handle resets to default 240px.
      await handle.dblclick();
      await expect
        .poll(async () => Math.round((await sidebar.boundingBox())?.width ?? 0))
        .toBe(240);

      // Collapse to 64px icon rail and verify persistence across reload.
      await page
        .getByRole("button", { name: "Réduire le menu latéral" })
        .click();
      await expect
        .poll(async () => Math.round((await sidebar.boundingBox())?.width ?? 0))
        .toBe(64);
      await page.reload();
      await settled(page);
      await expect
        .poll(async () => Math.round((await sidebar.boundingBox())?.width ?? 0))
        .toBe(64);

      // Expand back to 240px.
      await page
        .getByRole("button", { name: "Agrandir le menu latéral" })
        .click();
      await expect
        .poll(async () => Math.round((await sidebar.boundingBox())?.width ?? 0))
        .toBe(240);
    });

    await test.step("Docked AI Assistant & Editor side panels resize and persist", async () => {
      await page
        .getByRole("button", { name: "Assistant", exact: true })
        .click();
      const assistant = page.locator('aside[aria-label="Assistant"]');
      await expect(assistant).toBeVisible();
      const handle = page.getByRole("separator", {
        name: "Redimensionner le panneau Assistant",
      });
      // Drag left edge 60px leftward => widens assistant from 384px to ~444px.
      const hBox = await handle.boundingBox();
      if (!hBox) throw new Error("Assistant resize handle missing");
      await page.mouse.move(hBox.x + hBox.width / 2, hBox.y + 120);
      await page.mouse.down();
      await page.mouse.move(hBox.x + hBox.width / 2 - 60, hBox.y + 120, {
        steps: 6,
      });
      await page.mouse.up();
      const widened = Math.round((await assistant.boundingBox())?.width ?? 0);
      expect(widened).toBeGreaterThanOrEqual(430);

      // Editor Assistant shares the persisted width; Editor left panel resizes independently.
      const cv = draft(demo, "cv");
      await page.goto(`/editor/${cv.id}`);
      await settled(page);
      const header = page.locator("header").first();
      await header
        .getByRole("button", { name: "Assistant", exact: true })
        .click();
      const editorAssistant = page.locator('aside[aria-label="Assistant"]');
      await expect(editorAssistant).toBeVisible();
      const editorAssistantW = Math.round(
        (await editorAssistant.boundingBox())?.width ?? 0,
      );
      expect(Math.abs(editorAssistantW - widened)).toBeLessThanOrEqual(2);

      // Editor left Content panel: open, keyboard resize, and double-click reset.
      await header
        .getByRole("button", { name: "Contenu", exact: true })
        .click();
      const leftDrawer = page.locator('aside[aria-label="Contenu"]');
      await expect(leftDrawer).toBeVisible();
      const leftHandle = page.getByRole("separator", {
        name: "Redimensionner le panneau latéral",
      });
      await leftHandle.focus();
      await page.keyboard.press("Shift+ArrowRight");
      await expect
        .poll(async () =>
          Math.round((await leftDrawer.boundingBox())?.width ?? 0),
        )
        .toBe(368);
      await leftHandle.dblclick();
      await expect
        .poll(async () =>
          Math.round((await leftDrawer.boundingBox())?.width ?? 0),
        )
        .toBe(320);

      // Reset assistant width back to default so subsequent flows stay clean.
      await page
        .getByRole("separator", { name: "Redimensionner le panneau Assistant" })
        .dblclick();
    });

    await test.step("Report Options sidebar collapses for full-width landscape A4 preview", async () => {
      await page.goto("/report");
      await settled(page);
      const options = page.locator('aside[aria-label="Options du relevé"]');
      await expect(options).toBeVisible();
      const sheetBefore = await page
        .locator(".report")
        .first()
        .evaluate((el) => el.getBoundingClientRect().width);

      await page.getByRole("button", { name: "Masquer les options" }).click();
      await expect(options).toBeHidden();
      await expect
        .poll(() =>
          page
            .locator(".report")
            .first()
            .evaluate((el) => el.getBoundingClientRect().width),
        )
        .toBeGreaterThan(sheetBefore + 80);

      // Persists across reload and expands via header button.
      await page.reload();
      await settled(page);
      await expect(options).toBeHidden();
      await page.getByRole("button", { name: "Options", exact: true }).click();
      await expect(options).toBeVisible();
    });
  });
});

test.describe("tablet", () => {
  test.use({ viewport: { width: 820, height: 1180 } });

  test("the sidebar: icons in its middle, counts on them", async ({ page }) => {
    await startDemo(page);
    const sidebar = page.locator("aside").filter({
      has: page.getByRole("navigation", { name: "Navigation" }),
    });
    // Icons only at this width: each one in the middle, from the logo down.
    const middle = await sidebar.evaluate(
      (el) => el.getBoundingClientRect().left + el.clientWidth / 2,
    );
    const centres = await sidebar.locator("a, button").evaluateAll((controls) =>
      controls.flatMap((control) => {
        const box = control.querySelector("svg")?.getBoundingClientRect();
        return box?.width ? [box.left + box.width / 2] : [];
      }),
    );
    expect(centres.length, "icons measured").toBeGreaterThan(8);
    expect(
      Math.max(...centres.map((centre) => Math.abs(centre - middle))),
      "farthest icon from the middle, in px",
    ).toBeLessThanOrEqual(1);
    // The counts wider screens put after the labels, as badges on the icons.
    const edge = await sidebar.evaluate(
      (el) => el.getBoundingClientRect().left + el.clientWidth,
    );
    for (const label of ["Aujourd'hui", "Candidatures"]) {
      const badge = sidebar
        .getByRole("link", { name: new RegExp(`^${label}`) })
        .getByText(/^\d+$/)
        .locator("visible=true");
      await expect(badge, `${label}'s count`).toBeVisible();
      const box = await badge.boundingBox();
      expect(
        (box?.x ?? 0) + (box?.width ?? 0),
        `${label}'s count within the sidebar`,
      ).toBeLessThanOrEqual(edge);
    }
    await sidebar.screenshot({
      path: test.info().outputPath("tablet-sidebar.png"),
    });
  });
});

test.describe("offline", () => {
  test.use({ serviceWorkers: "allow" });

  test("once visited, Carnet opens offline", async ({ page, context }) => {
    // The landing page's pictures, each scrolled to: how many are shown,
    // loaded and kept by the service worker.
    const pictures = async () => {
      const images = page.locator('img[src*="/screens/"]');
      for (const image of await images.all())
        await image.scrollIntoViewIfNeeded();
      await expect
        .poll(() =>
          images.evaluateAll(async (all: HTMLImageElement[]) => {
            const kept = await Promise.all(
              all.map((i) => caches.match(i.currentSrc, { ignoreVary: true })),
            );
            return all.every((i, n) => i.complete && i.naturalWidth && kept[n]);
          }),
        )
        .toBe(true);
      return images.count();
    };

    const heading = page.getByRole("heading", {
      level: 1,
      name: "Votre recherche d'emploi, bien rangée.",
    });
    await page.goto("/");
    await dismissConsent(page);
    await page.evaluate(async () => {
      await navigator.serviceWorker.ready;
    });
    await page.reload();
    await page.waitForFunction(() => navigator.serviceWorker.controller);
    await expect(heading).toBeVisible();
    // Not cached in advance, the pictures are kept once shown.
    const shown = await pictures();
    expect(shown).toBeGreaterThan(0);

    await context.setOffline(true);
    await page.reload();
    await expect(heading).toBeVisible();
    expect(await pictures(), "the same pictures, offline").toBe(shown);
    await context.setOffline(false);
  });
});
