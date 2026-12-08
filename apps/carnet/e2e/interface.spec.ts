/**
 * The interface itself: floating panels, fields that keep their size, the
 * phone layout, the tablet sidebar, and offline use once visited.
 */
import type { Locator, Page } from "@playwright/test";
import type { Store } from "../src/lib/types";
import {
  dismissConsent,
  draft,
  expect,
  readStore,
  settled,
  startDemo,
  test,
  writeStore,
} from "./fixtures";
import { focusCheck } from "./focus";

test.use({ serviceWorkers: "block" });

/** The demo with a long offer summary on one application: six bullets, so it folds. */
function withOffer(demo: Store, id: string): Store {
  return {
    ...demo,
    applications: demo.applications.map((a) =>
      a.id === id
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
}

/**
 * How far the page scrolls sideways, against the layout viewport: on a phone,
 * window.innerWidth widens to whatever overflows, so it would always say 0.
 */
function sideways(page: Page): Promise<number> {
  return page.evaluate(
    () =>
      document.documentElement.scrollWidth -
      document.documentElement.clientWidth,
  );
}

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

  test("phone field: fits, never zooms, a country by touch", async ({
    page,
  }) => {
    await startDemo(page);
    for (const theme of ["light", "dark"] as const) {
      await page.evaluate((next) => {
        localStorage.setItem("carnet-theme", next);
      }, theme);
      // A full load: the theme is read once, and a hash alone would not reload.
      await page.goto("/profile");
      await settled(page);
      const number = page.getByLabel("Téléphone", { exact: true });
      const code = page.getByRole("button", { name: /^Indicatif/ });
      await number.scrollIntoViewIfNeeded();
      // 16 px at least, or iOS zooms in on focus.
      expect(await number.evaluate((el) => getComputedStyle(el).fontSize)).toBe(
        "16px",
      );
      const field = await number.evaluate((el) => {
        const box = el.parentElement?.getBoundingClientRect();
        return box ? [box.left, box.right] : [0, 0];
      });
      expect(field[0]).toBeGreaterThanOrEqual(0);
      expect(field[1]).toBeLessThanOrEqual(390);

      await code.tap();
      const picker = page.getByRole("dialog", { name: "Indicatif du pays" });
      await expect(picker).toBeVisible();
      const box = await picker.boundingBox();
      expect(box?.x ?? -1).toBeGreaterThanOrEqual(0);
      expect((box?.x ?? 0) + (box?.width ?? 999)).toBeLessThanOrEqual(390);
      await page.screenshot({
        path: test.info().outputPath(`phone-${theme}-phone-picker.png`),
        animations: "disabled",
      });
      await picker
        .getByRole("option", { name: /^FR France/ })
        .first()
        .tap();
      await expect(picker).toBeHidden();
      await expect(code).toHaveAccessibleName(/France \(\+33\)$/);
      await number.fill("0612345678");
      await number.blur();
      await expect(number).toHaveValue("6 12 34 56 78");
      await expect
        .poll(async () => (await readStore(page)).profile.contact.phone)
        .toBe("+33 6 12 34 56 78");
      await page.screenshot({
        path: test.info().outputPath(`phone-${theme}-phone-field.png`),
      });
      // The next round starts from Belgium again, once saved.
      await number.fill("+32 470 12 34 56");
      await expect(code).toHaveAccessibleName(/Belgique \(\+32\)$/);
      await number.blur();
      await expect
        .poll(async () => (await readStore(page)).profile.contact.phone)
        .toBe("+32 470 12 34 56");
    }
  });

  test("tracking fits the screen; the editor is a preview", async ({
    page,
  }) => {
    const demo = await startDemo(page);
    const app = demo.applications[0];
    if (app) await writeStore(page, withOffer(demo, app.id));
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
        const overflow = await sideways(page);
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
          const offer = page.locator("section").filter({
            has: page.getByRole("heading", {
              name: "Résumé de l'offre",
              exact: true,
            }),
          });
          // Long summaries fold to two bullets so Notes stays close.
          await expect(
            offer.getByRole("button", { name: /Afficher tout le résumé/ }),
          ).toBeVisible();
          await expect(offer.getByRole("listitem")).toHaveCount(2);
          const [offerBox, notesBox, timelineBox] = await Promise.all([
            offer.boundingBox(),
            notes.boundingBox(),
            timeline.boundingBox(),
          ]);
          expect(
            offerBox?.y ?? Number.POSITIVE_INFINITY,
            "Offer summary sits above Notes on phone",
          ).toBeLessThan(notesBox?.y ?? 0);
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
    const editorOverflow = await sideways(page);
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

/**
 * Every count badge on a sidebar icon, whole: inside its nav item and inside
 * each box that clips it, up to the sidebar. Returns the badges' texts.
 */
async function expectBadgesWhole(sidebar: Locator, label: string) {
  const { texts, bad } = await sidebar.evaluate((root) => {
    const texts: string[] = [];
    const bad: string[] = [];
    for (const link of root.querySelectorAll("nav a")) {
      for (const badge of link.querySelectorAll("span")) {
        const text = badge.textContent ?? "";
        const style = getComputedStyle(badge);
        if (!/^(\d+|99\+)$/.test(text)) continue;
        if (style.display === "none" || style.position !== "absolute") continue;
        texts.push(text);
        const r = badge.getBoundingClientRect();
        for (let box: Element | null = link; box; box = box.parentElement) {
          const clips =
            box === link ||
            box === root ||
            getComputedStyle(box).overflowX !== "visible";
          if (clips) {
            const b = box.getBoundingClientRect();
            if (
              r.left < b.left - 0.5 ||
              r.right > b.right + 0.5 ||
              r.top < b.top - 0.5 ||
              r.bottom > b.bottom + 0.5
            )
              bad.push(
                `${text} [${r.left}..${r.right}] outside <${box.tagName}> [${b.left}..${b.right}]`,
              );
          }
          if (box === root) break;
        }
      }
    }
    return { texts, bad };
  });
  expect(bad, `${label}: badges whole`).toEqual([]);
  return texts;
}

/** The demo with every application thirteen times: counts of two and three digits. */
function crowded(demo: Store): Store {
  return {
    ...demo,
    applications: Array.from({ length: 13 }, (_, n) =>
      demo.applications.map((a) => ({ ...a, id: `${a.id}-${n}` })),
    ).flat(),
  };
}

/** Assert no visible non-separator, non-popover child bleeds outside its panel's horizontal bounds. */
async function expectContained(panel: Locator, label: string) {
  const leaks = await panel.evaluate((root) => {
    const pRect = root.getBoundingClientRect();
    const bad: string[] = [];
    for (const el of root.querySelectorAll<HTMLElement>(
      "a, button, input, select, textarea, svg, [role='radiogroup']",
    )) {
      if (el.closest("[popover], [role='separator']")) continue;
      const cs = getComputedStyle(el);
      if (cs.display === "none" || cs.visibility === "hidden") continue;
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      if (r.left < pRect.left - 1 || r.right > pRect.right + 1) {
        bad.push(
          `${el.tagName.toLowerCase()}(${el.getAttribute("aria-label") || el.textContent?.trim().slice(0, 24) || ""}) [${Math.round(r.left)}..${Math.round(r.right)}] vs panel [${Math.round(pRect.left)}..${Math.round(pRect.right)}]`,
        );
      }
    }
    return bad;
  });
  expect(leaks, `${label} horizontal containment`).toEqual([]);
}

test.describe("desktop light and dark", () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test("collapsed rail: count badges whole, from one digit to 99+", async ({
    page,
  }) => {
    const demo = await startDemo(page);
    const sidebar = page.locator("aside").filter({
      has: page.getByRole("navigation", { name: "Navigation" }),
    });
    const width = async () =>
      Math.round((await sidebar.boundingBox())?.width ?? 0);
    await page.getByRole("button", { name: "Réduire le menu latéral" }).click();
    await expect.poll(width).toBe(64);
    expect(await expectBadgesWhole(sidebar, "demo counts")).toEqual(["6", "8"]);

    await writeStore(page, crowded(demo));
    for (const theme of ["light", "dark"] as const) {
      await page.evaluate((next) => {
        localStorage.setItem("carnet-theme", next);
      }, theme);
      await page.reload();
      await settled(page);
      await expect.poll(width).toBe(64);
      const texts = await expectBadgesWhole(sidebar, `crowded (${theme})`);
      expect(texts, "two- and three-digit counts").toContain("99+");
      expect(texts.some((text) => /^\d{2}$/.test(text))).toBe(true);
      await sidebar.screenshot({
        path: test.info().outputPath(`collapsed-badges-${theme}.png`),
      });
    }

    // The tablet's icon rail: the same badges, the same room.
    await page.setViewportSize({ width: 820, height: 1180 });
    await expect.poll(width).toBe(64);
    await expectBadgesWhole(sidebar, "tablet rail (dark)");
    await sidebar.screenshot({
      path: test.info().outputPath("tablet-badges-dark.png"),
    });
  });

  test("phone field: country picker, pasted numbers, saved form", async ({
    page,
  }) => {
    await startDemo(page);
    // French puts a no-break space before the colon.
    const named = (country: string, dial: string) =>
      new RegExp(`^Indicatif\\s: ${country} \\(\\+${dial}\\)$`);
    const phoneOf = async () => (await readStore(page)).profile.contact.phone;
    await page.goto("/profile#contact");
    await settled(page);
    const number = page.getByLabel("Téléphone", { exact: true });
    const code = page.getByRole("button", { name: /^Indicatif/ });
    // No number yet: the browser's country (fr-BE).
    await expect(code).toHaveAccessibleName(named("Belgique", "32"));
    await expect(number).toHaveAttribute("type", "tel");
    await expect(number).toHaveAttribute("autocomplete", "tel-national");

    await test.step("a national number loses its trunk 0", async () => {
      await number.fill("0470123456");
      await number.blur();
      await expect(number).toHaveValue("470 12 34 56");
      await expect.poll(phoneOf).toBe("+32 470 12 34 56");
    });

    await test.step("a pasted international number switches the country", async () => {
      await number.fill("");
      await page.evaluate(() =>
        navigator.clipboard.writeText("+33 6 12 34 56 78"),
      );
      await number.press("Control+V");
      await expect(code).toHaveAccessibleName(named("France", "33"));
      await expect(number).toHaveValue("6 12 34 56 78");
      await expect.poll(phoneOf).toBe("+33 6 12 34 56 78");
      await number.fill("0032 470 12 34 56");
      await expect(code).toHaveAccessibleName(named("Belgique", "32"));
      await expect.poll(phoneOf).toBe("+32 470 12 34 56");
    });

    await test.step("the picker: by dial code, by name, from the keyboard", async () => {
      await code.click();
      const picker = page.getByRole("dialog", { name: "Indicatif du pays" });
      const search = picker.getByRole("combobox");
      await expect(search).toBeFocused();
      await expect(
        picker.getByRole("option").first(),
        "the current country leads the suggestions",
      ).toContainText("Belgique");
      await search.fill("+352");
      await expect(picker.getByRole("option")).toHaveCount(1);
      await search.press("Enter");
      await expect(picker).toBeHidden();
      await expect(number).toBeFocused();
      await expect(code).toHaveAccessibleName(named("Luxembourg", "352"));
      await expect.poll(phoneOf).toBe("+352 470 123 456");

      await code.press("Enter");
      await expect(search).toBeFocused();
      await search.fill("allem");
      await expect(picker.getByRole("option").first()).toContainText(
        "Allemagne",
      );
      await page.screenshot({
        path: test.info().outputPath("desktop-phone-picker.png"),
        animations: "disabled",
      });
      await search.press("ArrowDown");
      await search.press("ArrowUp");
      await search.press("Enter");
      await expect(code).toHaveAccessibleName(named("Allemagne", "49"));
      await expect.poll(phoneOf).toBe("+49 470 12 34 56");
      await code.click();
      await search.fill("zzz");
      await expect(picker).toContainText("Aucun pays pour « zzz ».");
      await page.keyboard.press("Escape");
      await expect(picker).toBeHidden();
    });

    await test.step("Canada and the US share +1: the area code keeps Canada", async () => {
      await code.click();
      const picker = page.getByRole("dialog", { name: "Indicatif du pays" });
      await picker.getByRole("combobox").fill("canada");
      await picker.getByRole("combobox").press("Enter");
      await expect(code).toHaveAccessibleName(named("Canada", "1"));
      await number.fill("416 555 0123");
      await number.blur();
      await expect.poll(phoneOf).toBe("+1 416 555 0123");
      await page.reload();
      await settled(page);
      await expect(code).toHaveAccessibleName(named("Canada", "1"));
      await expect(number).toHaveValue("416 555 0123");
      // A New York number under Canada is American.
      await number.fill("212 555 0123");
      await expect(code).toHaveAccessibleName(named("États-Unis", "1"));
      // Back to the German number the next step expects.
      await number.fill("+49 470 12 34 56");
      await number.blur();
      await expect.poll(phoneOf).toBe("+49 470 12 34 56");
    });

    await test.step("left on an unfinished code, the saved number shows", async () => {
      await number.fill("+3");
      await number.blur();
      await expect(number).toHaveValue("470 12 34 56");
      await expect(code).toHaveAccessibleName(named("Allemagne", "49"));
      expect(await phoneOf()).toBe("+49 470 12 34 56");
      // Cleared on purpose, the profile has no number any more.
      await number.fill("");
      await number.blur();
      await expect.poll(phoneOf).toBeUndefined();
      await number.fill("+49 470 12 34 56");
      await number.blur();
      await expect.poll(phoneOf).toBe("+49 470 12 34 56");
    });

    await test.step("saved, and an older number loads untouched", async () => {
      await page.reload();
      await settled(page);
      await expect(code).toHaveAccessibleName(named("Allemagne", "49"));
      await expect(number).toHaveValue("470 12 34 56");

      const legacy = await readStore(page);
      legacy.profile.contact.phone = "0470 12 34 56";
      await writeStore(page, legacy);
      await page.reload();
      await settled(page);
      await expect(code).toHaveAccessibleName(named("Belgique", "32"));
      await expect(number).toHaveValue("470 12 34 56");
      expect(await phoneOf(), "not rewritten until edited").toBe(
        "0470 12 34 56",
      );
      await page.screenshot({
        path: test.info().outputPath("desktop-light-phone-field.png"),
        animations: "disabled",
      });
    });
  });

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

    await test.step("Settings: card spacing harmony, icon alignment, InfoPopover hover-preview + click-to-pin", async () => {
      await page.goto("/settings");
      await settled(page);
      await expect(
        page.getByRole("navigation", { name: "Sections des réglages" }),
      ).toBeVisible();

      // 1. Divided card headers have symmetrical top/bottom padding and uniform height.
      const headerMetrics = await page.evaluate(() => {
        const ids = ["backup", "assistant", "preferences"];
        return ids.map((id) => {
          const card = document.getElementById(id);
          const header = card?.querySelector(":scope > header");
          const heading = header?.querySelector("h2");
          if (!header || !heading) return null;
          const hRect = header.getBoundingClientRect();
          const tRect = heading.getBoundingClientRect();
          return {
            id,
            height: hRect.height,
            topGap: tRect.top - hRect.top,
            bottomGap: hRect.bottom - tRect.bottom,
          };
        });
      });
      for (const m of headerMetrics) {
        expect(m, "divided card header present").not.toBeNull();
        if (!m) continue;
        expect(
          Math.abs(m.topGap - m.bottomGap),
          `${m.id} vertical header padding symmetry`,
        ).toBeLessThanOrEqual(2);
        expect(
          m.bottomGap,
          `${m.id} breathing room above divider`,
        ).toBeGreaterThanOrEqual(10);
      }
      const heights = headerMetrics.map((m) => m?.height ?? 0);
      expect(
        Math.max(...heights) - Math.min(...heights),
        "uniform flush card header height",
      ).toBeLessThanOrEqual(2);

      // 2. Right-aligned info icon in Vos données header lines up vertically with status row info icon.
      const headerInfo = page.getByRole("button", {
        name: "À propos du stockage local",
      });
      const rowInfo = page.getByRole("button", {
        name: "À propos de la protection du stockage",
      });
      const headerInfoBox = await headerInfo.boundingBox();
      const rowInfoBox = await rowInfo.boundingBox();
      expect(headerInfoBox).not.toBeNull();
      expect(rowInfoBox).not.toBeNull();
      if (headerInfoBox && rowInfoBox) {
        const headerCenterX = headerInfoBox.x + headerInfoBox.width / 2;
        const rowCenterX = rowInfoBox.x + rowInfoBox.width / 2;
        expect(
          Math.abs(headerCenterX - rowCenterX),
          "stacked info icons vertically aligned",
        ).toBeLessThanOrEqual(1);
      }

      // 3. InfoPopover: hover previews, grace bridge keeps it open when moving into panel, leaving closes it.
      const popover = page.locator("[popover='auto']:popover-open");
      await headerInfo.hover();
      await expect(popover).toBeVisible();
      await expect(popover.getByText(/dans ce navigateur/)).toBeVisible();
      // Move pointer into popover over its Profil link: stays open.
      await popover.getByRole("link", { name: "Profil" }).hover();
      await page.waitForTimeout(250);
      await expect(popover).toBeVisible();
      // Move away to neutral heading: closes cleanly after grace period.
      await page.getByRole("heading", { name: "Réglages", level: 1 }).hover();
      await expect(popover).toHaveCount(0);

      // 4. InfoPopover: hovering then clicking pins it open even after mouse moves away.
      await headerInfo.hover();
      await expect(popover).toBeVisible();
      await headerInfo.click();
      await expect(headerInfo).toHaveAttribute("data-pinned", "");
      await page.getByRole("heading", { name: "Réglages", level: 1 }).hover();
      await page.waitForTimeout(250);
      await expect(popover).toBeVisible();
      // Clicking the trigger while pinned toggles it off cleanly.
      await headerInfo.click();
      await expect(popover).toHaveCount(0);
      // Pin again and dismiss with Escape.
      await headerInfo.click();
      await expect(popover).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(popover).toHaveCount(0);

      // Capture FR light & dark, then EN light & dark for visual harmony audit.
      await page.mouse.move(10, 10);
      await page.evaluate(() =>
        (document.activeElement as HTMLElement)?.blur(),
      );
      await page.screenshot({
        path: test.info().outputPath("desktop-light-settings-fr.png"),
        fullPage: true,
        animations: "disabled",
      });
      await page.getByRole("radio", { name: "Sombre" }).first().click();
      await expect(page.locator("html")).toHaveClass(/\bdark\b/);
      await page.screenshot({
        path: test.info().outputPath("desktop-dark-settings-fr.png"),
        fullPage: true,
        animations: "disabled",
      });
      await page.getByRole("radio", { name: "EN" }).first().click();
      await expect(
        page.getByRole("heading", { name: "Settings", level: 1 }),
      ).toBeVisible();
      await page.screenshot({
        path: test.info().outputPath("desktop-dark-settings-en.png"),
        fullPage: true,
        animations: "disabled",
      });
      await page.getByRole("radio", { name: "Light" }).first().click();
      await expect(page.locator("html")).not.toHaveClass(/\bdark\b/);
      await page.screenshot({
        path: test.info().outputPath("desktop-light-settings-en.png"),
        fullPage: true,
        animations: "disabled",
      });
      // Switch back to FR for remaining checks.
      await page.getByRole("radio", { name: "FR" }).first().click();
      await expect(
        page.getByRole("heading", { name: "Réglages", level: 1 }),
      ).toBeVisible();
    });

    await test.step("Application Detail: Offer Summary & Notes prominent above the fold, collapsible summary", async () => {
      const target = demo.applications[0];
      await writeStore(page, withOffer(demo, target.id));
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
      await page.getByRole("radio", { name: "EN" }).first().click();
      await expect(
        page.getByRole("heading", { name: "Offer summary", exact: true }),
      ).toBeVisible();
      await page.getByRole("radio", { name: "Light" }).first().click();
      await expect(page.locator("html")).not.toHaveClass(/\bdark\b/);
      await page.screenshot({
        path: test.info().outputPath("desktop-light-application-en.png"),
        animations: "disabled",
      });
      await page.getByRole("radio", { name: "FR" }).first().click();
      await expect(
        page.getByRole("heading", { name: "Résumé de l'offre", exact: true }),
      ).toBeVisible();
    });

    await test.step("Main sidebar: containment at min width & retraction, keyboard resize, collapsed tooltips & persistence", async () => {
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
      await expectContained(sidebar, "sidebar default width (FR)");

      // Snap to minimum width (216px): footer controls & CTA stay strictly inside sidebar bounds.
      await handle.focus();
      await page.keyboard.press("Home");
      await expect
        .poll(async () => Math.round((await sidebar.boundingBox())?.width ?? 0))
        .toBe(216);
      await expectContained(sidebar, "sidebar minimum width 216px (FR)");
      // The French CTA, the longest label, still reads in full.
      const ctaLabel = sidebar
        .getByRole("button", { name: "Nouvelle candidature" })
        .locator("span")
        .first();
      expect(
        await ctaLabel.evaluate((el) => el.scrollWidth <= el.clientWidth),
        "CTA label fits at minimum width",
      ).toBe(true);
      await page.screenshot({
        path: test.info().outputPath("desktop-narrow-sidebar-fr.png"),
        animations: "disabled",
      });

      // Drag leftward past collapseThreshold (132px): stays contained during drag & snaps to 64px.
      const hBox = await handle.boundingBox();
      if (!hBox) throw new Error("Sidebar resize handle missing");
      await page.mouse.move(hBox.x + hBox.width / 2, hBox.y + 180);
      await page.mouse.down();
      await page.mouse.move(160, hBox.y + 180, { steps: 4 });
      await expectContained(sidebar, "sidebar during retraction drag");
      await page.mouse.move(100, hBox.y + 180, { steps: 4 });
      await page.mouse.up();
      await expect
        .poll(async () => Math.round((await sidebar.boundingBox())?.width ?? 0))
        .toBe(64);
      await expectContained(sidebar, "sidebar collapsed via drag");

      // Collapsed sidebar tooltips appear to the right of the 64px rail for every icon-only control.
      const sBox = await sidebar.boundingBox();
      if (!sBox) throw new Error("Sidebar missing");
      const tooltip = page.getByRole("tooltip");
      for (const target of [
        {
          locator: sidebar.getByRole("link", { name: /Candidatures/ }),
          expected: "Candidatures",
        },
        {
          locator: sidebar.getByRole("button", { name: /^Accès rapide/ }),
          expected: /Accès rapide/,
        },
        {
          locator: sidebar.getByRole("button", { name: "Assistant" }),
          expected: "Assistant",
        },
        {
          locator: sidebar.getByRole("link", { name: "Réglages" }),
          expected: "Réglages",
        },
        {
          locator: sidebar.getByRole("button", {
            name: "Affichage et confidentialité",
          }),
          expected: "Affichage et confidentialité",
        },
        {
          locator: sidebar.getByRole("button", {
            name: "Agrandir le menu latéral",
          }),
          expected: "Agrandir le menu latéral",
        },
      ]) {
        await target.locator.hover();
        await expect(tooltip).toBeVisible();
        await expect(tooltip).toHaveText(target.expected);
        const tBox = await tooltip.boundingBox();
        expect(
          tBox?.x ?? 0,
          `tooltip ${String(target.expected)} sits right of the rail`,
        ).toBeGreaterThanOrEqual(sBox.x + sBox.width - 1);
      }
      // Capture collapsed sidebar with active tooltip on Quick-Jump (showing Ctrl K shortcut).
      await sidebar.getByRole("button", { name: /^Accès rapide/ }).hover();
      await expect(tooltip).toContainText("Ctrl K");
      await page.screenshot({
        path: test.info().outputPath("desktop-collapsed-sidebar-tooltip.png"),
        animations: "disabled",
      });

      // Collapsed state persists across reload.
      await page.reload();
      await settled(page);
      await expect
        .poll(async () => Math.round((await sidebar.boundingBox())?.width ?? 0))
        .toBe(64);

      // Expand back, resize via keyboard (+16 + 48 => 304px), persist, double-click reset to 240px.
      await page
        .getByRole("button", { name: "Agrandir le menu latéral" })
        .click();
      await expect
        .poll(async () => Math.round((await sidebar.boundingBox())?.width ?? 0))
        .toBe(216);
      await handle.dblclick();
      await expect
        .poll(async () => Math.round((await sidebar.boundingBox())?.width ?? 0))
        .toBe(240);
      await handle.focus();
      await page.keyboard.press("ArrowRight");
      await page.keyboard.press("Shift+ArrowRight");
      await expect
        .poll(async () => Math.round((await sidebar.boundingBox())?.width ?? 0))
        .toBe(304);
      await page.reload();
      await settled(page);
      await expect
        .poll(async () => Math.round((await sidebar.boundingBox())?.width ?? 0))
        .toBe(304);
      await handle.dblclick();
      await expect
        .poll(async () => Math.round((await sidebar.boundingBox())?.width ?? 0))
        .toBe(240);
    });

    await test.step("Docked AI Assistant & Editor side panels resize, stay contained at min width, and persist", async () => {
      await page
        .getByRole("button", { name: "Assistant", exact: true })
        .click();
      const assistant = page.locator('aside[aria-label="Assistant"]');
      await expect(assistant).toBeVisible();
      // The panel loads lazily: check its real content, not the spinner.
      await expect(
        assistant.getByRole("button", { name: "Fermer l'assistant" }),
      ).toBeVisible();
      const handle = page.getByRole("separator", {
        name: "Redimensionner le panneau Assistant",
      });

      // Snap assistant to min width (300px): French connect buttons wrap cleanly inside panel.
      await handle.focus();
      await page.keyboard.press("Home");
      await expect
        .poll(async () =>
          Math.round((await assistant.boundingBox())?.width ?? 0),
        )
        .toBe(300);
      await expectContained(assistant, "assistant minimum width 300px (FR)");
      await page.screenshot({
        path: test.info().outputPath("desktop-narrow-assistant-fr.png"),
        animations: "disabled",
      });
      await handle.dblclick();
      await expect
        .poll(async () =>
          Math.round((await assistant.boundingBox())?.width ?? 0),
        )
        .toBe(384);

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

      // Editor Assistant shares the persisted width; Editor left panel resizes and stays contained at min width.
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

      // Editor left Content panel: open, check containment at min width (240px), keyboard resize, reset.
      await header
        .getByRole("button", { name: "Contenu", exact: true })
        .click();
      const leftDrawer = page.locator('aside[aria-label="Contenu"]');
      await expect(leftDrawer).toBeVisible();
      const leftHandle = page.getByRole("separator", {
        name: "Redimensionner le panneau latéral",
      });
      await leftHandle.focus();
      await page.keyboard.press("Home");
      await expect
        .poll(async () =>
          Math.round((await leftDrawer.boundingBox())?.width ?? 0),
        )
        .toBe(240);
      await expectContained(leftDrawer, "editor CV left drawer 240px (FR)");

      // Also verify Letter left drawer (Place + Date stack cleanly at 240px).
      const letter = draft(demo, "letter");
      await page.goto(`/editor/${letter.id}`);
      await settled(page);
      const letterDrawer = page.locator('aside[aria-label="Contenu"]');
      await expect(letterDrawer).toBeVisible();
      await expectContained(
        letterDrawer,
        "editor Letter left drawer 240px (FR)",
      );

      // Return to CV and verify keyboard resize + double-click reset.
      await page.goto(`/editor/${cv.id}`);
      await settled(page);
      await leftHandle.dblclick();
      await expect
        .poll(async () =>
          Math.round((await leftDrawer.boundingBox())?.width ?? 0),
        )
        .toBe(320);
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

    await test.step("Report Options sidebar stays contained at min width and collapses for full-width landscape A4 preview", async () => {
      await page.goto("/report");
      await settled(page);
      const options = page.locator('aside[aria-label="Options du relevé"]');
      await expect(options).toBeVisible();
      const reportHandle = page.getByRole("separator", {
        name: "Redimensionner les options du relevé",
      });
      await reportHandle.focus();
      await page.keyboard.press("Home");
      await expect
        .poll(async () => Math.round((await options.boundingBox())?.width ?? 0))
        .toBe(220);
      await expectContained(options, "report options minimum width 220px (FR)");
      await reportHandle.dblclick();
      await expect
        .poll(async () => Math.round((await options.boundingBox())?.width ?? 0))
        .toBe(288);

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
    await expectBadgesWhole(sidebar, "tablet rail");
    await sidebar.screenshot({
      path: test.info().outputPath("tablet-sidebar.png"),
    });
    // Hovering an icon in the tablet icon rail shows its tooltip to the right.
    const tabletBox = await sidebar.boundingBox();
    await sidebar.getByRole("link", { name: /Candidatures/ }).hover();
    const tooltip = page.getByRole("tooltip");
    await expect(tooltip).toBeVisible();
    await expect(tooltip).toHaveText("Candidatures");
    const tipBox = await tooltip.boundingBox();
    expect(tipBox?.x ?? 0).toBeGreaterThanOrEqual(
      (tabletBox?.x ?? 0) + (tabletBox?.width ?? 0) - 1,
    );
  });

  test("the editor's header: whole at every width, one switcher", async ({
    page,
  }) => {
    const demo = await startDemo(page);
    // A draft with an application: the header's fullest.
    const cv = demo.documents.find(
      (d) => d.kind === "cv" && !d.sentAt && d.applicationId,
    );
    if (!cv) throw new Error("No CV in preparation for an application.");
    await page.goto(`/editor/${cv.id}`);
    await settled(page);
    const header = page.locator("header").first();
    for (const width of [1440, 1280, 1100, 1024, 900, 820, 768, 640, 390]) {
      await page.setViewportSize({ width, height: 900 });
      expect
        .soft(await sideways(page), `no sideways scrolling at ${width}px`)
        .toBe(0);
      await expectContained(header, `editor header at ${width}px`);
      await expect(
        page.getByRole("button", { name: /Imprimer \/ PDF|^PDF$/ }),
        `print at ${width}px`,
      ).toBeInViewport({ ratio: 1 });
      // In the header or in the strip under it, never both.
      await expect(
        page.getByRole("group", { name: "Changer de document" }),
        `one CV | Letter switcher at ${width}px`,
      ).toHaveCount(1);
    }
  });
});

test.describe("on a Mac", () => {
  test.use({
    userAgent:
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  });

  test("shortcuts read ⌘, and work with it", async ({ page }) => {
    const demo = await startDemo(page);
    await expect(
      page.getByRole("button", { name: /^Rechercher/ }).locator("kbd"),
    ).toHaveText("⌘K");
    await page.keyboard.press("Meta+k");
    await expect(
      page.getByRole("dialog", { name: "Accès rapide" }),
    ).toBeVisible();
    await page.keyboard.press("Escape");

    await page.goto(`/editor/${draft(demo, "cv").id}`);
    const undo = page.getByRole("button", { name: "Annuler (⌘Z)" });
    const redo = page.getByRole("button", { name: "Rétablir (⌘⇧Z)" });
    await page.locator(".paper [contenteditable]").nth(2).click();
    await page.keyboard.press("Control+End");
    await page.keyboard.type(" x");
    await page.locator("body").click({ position: { x: 5, y: 300 } });
    await page.keyboard.press("Meta+z");
    await expect(undo).toBeDisabled();
    await page.keyboard.press("Meta+Shift+z");
    await expect(redo).toBeDisabled();
    await expect(undo).toBeEnabled();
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
    // A file opened in the tab is that file, not the app (the schema's $id).
    const schema = await page.goto("/profile.schema.json");
    expect(schema?.headers()["content-type"]).toContain("application/json");
    await page.goto("/");
    await expect(heading).toBeVisible();

    await context.setOffline(true);
    await page.reload();
    await expect(heading).toBeVisible();
    expect(await pictures(), "the same pictures, offline").toBe(shown);
    await context.setOffline(false);
  });
});
