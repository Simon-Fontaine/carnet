/**
 * First steps: the landing page, consent, a profile in a few fields, an
 * import, the guided tour.
 */
import {
  dismissConsent,
  expect,
  readStore,
  settled,
  startDemo,
  test,
} from "./fixtures";
import { importedProfile } from "./mocks";

test("landing: consent, language, privacy page", async ({ page }) => {
  await page.goto("/");
  await expect(
    page.getByRole("heading", {
      level: 1,
      name: "Votre recherche d'emploi, bien rangée.",
    }),
  ).toBeVisible();
  await expect(
    page.getByText("Vos données restent sur votre appareil.").first(),
  ).toBeVisible();

  await test.step("consent is asked once, and can be reviewed", async () => {
    const consent = page.getByRole("region", { name: "Mesure d'audience" });
    await expect(consent).toBeVisible();
    await page.screenshot({ path: test.info().outputPath("landing-fr.png") });
    await consent.getByRole("button", { name: "Refuser" }).click();
    await expect(consent).toBeHidden();
    await page.getByRole("button", { name: "Mesure d'audience" }).click();
    await expect(
      consent.getByText("Vous avez refusé la mesure d'audience."),
    ).toBeVisible();
    await consent.getByRole("button", { name: "Refuser" }).click();
    await expect(
      page.locator('script[src*="/_vercel/insights"]'),
      "no analytics script after a refusal",
    ).toHaveCount(0);
  });

  await test.step("English and back", async () => {
    await page.getByRole("radio", { name: "EN", exact: true }).click();
    await expect(
      page.getByRole("heading", {
        level: 1,
        name: "Your job search, in good order.",
      }),
    ).toBeVisible();
    await page.getByRole("radio", { name: "FR", exact: true }).click();
  });

  await test.step("no horizontal scroll on a phone", async () => {
    const size = page.viewportSize();
    await page.setViewportSize({ width: 390, height: 844 });
    const overflow = await page.evaluate(
      () =>
        document.documentElement.scrollWidth -
        document.documentElement.clientWidth,
    );
    expect(overflow).toBe(0);
    if (size) await page.setViewportSize(size);
  });

  await test.step("the privacy page names the AI providers", async () => {
    await page.getByRole("link", { name: "Confidentialité" }).first().click();
    await expect(
      page.getByRole("heading", { level: 1, name: "Confidentialité" }),
    ).toBeVisible();
    await expect(page.getByText("api.anthropic.com").first()).toBeVisible();
    await page.screenshot({
      path: test.info().outputPath("privacy-fr.png"),
      fullPage: true,
    });
  });
});

test("welcome: a profile in a few fields", async ({ page }) => {
  await page.goto("/welcome");
  await expect(
    page.getByRole("heading", { level: 1, name: "Bienvenue dans Carnet" }),
  ).toBeVisible();
  await dismissConsent(page);
  await page.screenshot({ path: test.info().outputPath("welcome-fr.png") });

  const others = page.getByRole("region", { name: "Autres options" });
  await expect(
    others.getByRole("button", { name: /Explorer la démo/ }),
  ).toBeVisible();
  await expect(
    others.getByRole("button", { name: /Restaurer une sauvegarde/ }),
  ).toBeVisible();

  const create = page.getByRole("button", { name: /Créer mon profil/ });
  await create.click();
  await expect(create).toHaveAttribute("aria-expanded", "true");
  await expect(page.getByLabel("Prénom et nom")).toBeFocused();
  await page.getByLabel("Prénom et nom").fill("Alex Exemple");
  await page.getByLabel("Titre").fill("Comptable");
  await page.getByLabel("E-mail").fill("alex@example.org");
  await page.getByLabel("Ville").fill("Liège");
  await page.getByRole("button", { name: "Créer mon carnet" }).click();

  await expect(page).toHaveURL(/\/profile$/);
  await expect(page.getByLabel("Prénom et nom")).toHaveValue("Alex Exemple");
  const store = await readStore(page);
  expect(store.startedAt, "the store is started").toBeTruthy();
  expect(store.profile.contact.location?.city).toBe("Liège");
});

test("import: an existing CV, through another AI", async ({ page }) => {
  await page.goto("/welcome");
  await dismissConsent(page);
  await page.getByRole("button", { name: /Importer mon CV existant/ }).click();
  const dialog = page.getByRole("dialog");
  await dialog
    .getByLabel("Texte de votre CV")
    .fill(
      "Alex Exemple\nComptable\nalex@example.org · Liège · www.example.org\n\nEXPÉRIENCE\nComptable, Exemple SA, Liège — mars 2021 à aujourd'hui\n• Clôtures mensuelles\n",
    );

  await test.step("the request is copied with the rules and the CV", async () => {
    await dialog.getByRole("button", { name: "Copier la demande" }).click();
    const request = await page.evaluate(() => navigator.clipboard.readText());
    expect(request).toContain("<cv>");
    expect(request).toContain("carnet-profile");
    expect(request).toContain("Never invent");
  });

  await test.step("the answer is read, repaired and kept", async () => {
    await dialog
      .getByLabel("Réponse de l'IA")
      .fill(
        `Voici :\n\`\`\`json\n${JSON.stringify(importedProfile, null, 2)}\n\`\`\``,
      );
    await dialog.getByRole("button", { name: "Lire la réponse" }).click();
    await expect(dialog.getByText("Alex Exemple")).toBeVisible();
    await page.screenshot({
      path: test.info().outputPath("import-preview.png"),
    });
    await dialog.getByRole("button", { name: "Utiliser ce profil" }).click();
    await expect(page).toHaveURL(/\/profile$/);
    const { profile } = await readStore(page);
    const section = profile.sections[0];
    const entry = section?.kind === "entries" ? section.entries[0] : undefined;
    // "3/2021", "www.…" and "Exp 1" would not pass validation as they are.
    expect(entry?.period?.start).toBe("2021-03");
    expect(profile.contact.website).toBe("https://www.example.org");
    expect(entry?.id).toMatch(/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/);
  });
});

test.describe("the guided tour", () => {
  test.use({ tour: true });

  test("first visit: Next, Back, Skip; again from Réglages", async ({
    page,
  }) => {
    await startDemo(page);
    const card = page.getByRole("dialog");

    await test.step("it starts by itself, the keyboard on Next", async () => {
      await expect(card).toHaveAccessibleName("Votre profil");
      await expect(card.getByText("1 / 6")).toBeVisible();
      await expect(card.getByRole("button", { name: "Suivant" })).toBeFocused();
      await card.getByRole("button", { name: "Suivant" }).click();
      await expect(card).toHaveAccessibleName("Vos candidatures");
      await expect(card.getByText("2 / 6")).toBeVisible();
      await card.getByRole("button", { name: "Retour" }).click();
      await expect(card.getByText("1 / 6")).toBeVisible();
      await page.screenshot({ path: test.info().outputPath("tour.png") });
    });

    await test.step("skipped, it stays so", async () => {
      await card.getByRole("button", { name: "Passer" }).click();
      await expect(card).toHaveCount(0);
      await page.reload();
      await settled(page);
      await expect(card).toHaveCount(0);
    });

    await test.step("Réglages plays it again, to the end", async () => {
      await page.goto("/settings");
      await page
        .getByRole("button", { name: "Revoir la visite guidée" })
        .click();
      for (const step of [2, 3, 4, 5, 6]) {
        await card.getByRole("button", { name: "Suivant" }).click();
        await expect(card.getByText(`${step} / 6`)).toBeVisible();
      }
      await expect(card).toHaveAccessibleName("Votre sauvegarde");
      await card.getByRole("button", { name: "Terminer" }).click();
      await expect(card).toHaveCount(0);
    });

    await test.step("on a phone, the card fits the screen", async () => {
      await page.setViewportSize({ width: 390, height: 844 });
      await page
        .getByRole("button", { name: "Revoir la visite guidée" })
        .click();
      await expect(card).toBeVisible();
      const box = await card.boundingBox();
      expect(box?.x).toBeGreaterThanOrEqual(0);
      expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(390);
      await page.screenshot({ path: test.info().outputPath("tour-phone.png") });
      await card.getByRole("button", { name: "Passer" }).click();
    });
  });
});
