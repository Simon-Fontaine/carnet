/**
 * Carnet's pictures, made from the demo's fictional data in the production
 * build (`npm run screens -w carnet`): the landing's screenshots in French and
 * English, light and dark (public/screens), the link preview (public/og.png)
 * and the portfolio's two Carnet images (light). Run it last, once the
 * interface is final. The AI is mocked and the guided tour stays away, as in
 * the e2e checks.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { Page } from "@playwright/test";
import { expect, readStore, settled, test } from "./fixtures";

// The service worker would answer some requests before the mocks could.
// Drawn at twice the size, then scaled down: sharp text on every screen.
test.use({ serviceWorkers: "block", deviceScaleFactor: 2 });

const themes = ["light", "dark"] as const;
const desktop = { width: 1440, height: 900 };
/** The top of a phone's screen: the landing shows it on small screens. */
const phone = { width: 390, height: 844, shown: 720 };

/** A path from apps/carnet. */
const at = (path: string) =>
  fileURLToPath(new URL(`../${path}`, import.meta.url));

/**
 * Re-encodes a screenshot at `width` × `height` with Chrome's own encoders
 * (no image library to install): WebP, or PNG for og.png.
 */
async function encode(
  page: Page,
  png: Buffer,
  width: number,
  height: number,
  type: "image/webp" | "image/png" = "image/webp",
) {
  const data = await page.evaluate(
    async ({ png, width, height, type }) => {
      const image = new Image();
      image.src = `data:image/png;base64,${png}`;
      await image.decode();
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext("2d");
      if (!context) throw new Error("No 2D canvas here.");
      context.imageSmoothingQuality = "high";
      context.drawImage(image, 0, 0, width, height);
      return canvas.toDataURL(type, 0.85).split(",")[1];
    },
    { png: png.toString("base64"), width, height, type },
  );
  return Buffer.from(data, "base64");
}

/**
 * The page in both themes, saved as public/screens/<name>-<lang>-<theme>.webp
 * (desktop shots at 1.5×, phone shots at 2×). Returns the light one, as drawn.
 */
async function shoot(page: Page, name: string, lang: string) {
  // No toast over the picture ("Offer summary saved", say).
  const toasts = page.locator(
    '[popover="manual"][aria-live="polite"] > div > div',
  );
  for (const toast of await toasts.all())
    await toast.getByRole("button").last().click();
  await expect(toasts).toHaveCount(0);
  // Nor the demo's notice: the pictures' alt texts already say the data is
  // fictional, and the page itself should take the space.
  await page
    .getByRole("status")
    .filter({
      hasText: /Vous explorez Carnet|You are exploring Carnet/,
    })
    .evaluateAll((notices) => {
      for (const notice of notices) (notice as HTMLElement).hidden = true;
    });
  const onPhone = name.endsWith("-phone");
  let light: Buffer | undefined;
  for (const theme of themes) {
    await page.emulateMedia({ colorScheme: theme });
    await settled(page);
    const png = await page.screenshot(
      onPhone
        ? { clip: { x: 0, y: 0, width: phone.width, height: phone.shown } }
        : {},
    );
    const webp = onPhone
      ? await encode(page, png, phone.width * 2, phone.shown * 2)
      : await encode(page, png, desktop.width * 1.5, desktop.height * 1.5);
    mkdirSync(at("public/screens"), { recursive: true });
    writeFileSync(at(`public/screens/${name}-${lang}-${theme}.webp`), webp);
    if (theme === "light") light = png;
  }
  await page.emulateMedia({ colorScheme: "light" });
  if (!light) throw new Error("No light screenshot.");
  return light;
}

/** The link preview: the promise on the left, the editor on the right. */
function ogPage(css: string[], logo: string, editor: Buffer) {
  const nbsp = " ";
  return `<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8">
${css.map((href) => `<link rel="stylesheet" href="${href}">`).join("\n")}
<style>
  html, body { margin: 0; width: 1200px; height: 630px; overflow: hidden; }
  body { position: relative; background: var(--bg); color: var(--ink); font-family: "Figtree Variable", sans-serif; }
  .text { position: absolute; left: 64px; top: 0; bottom: 0; width: 500px; display: flex; flex-direction: column; justify-content: center; }
  .logo { zoom: 1.35; }
  h1 { margin: 28px 0 0; font-family: "Bricolage Grotesque Variable", sans-serif; font-size: 54px; line-height: 1.08; font-weight: 600; letter-spacing: -0.02em; text-wrap: balance; }
  p { margin: 20px 0 0; font-size: 21px; line-height: 1.45; color: var(--ink-2); text-wrap: pretty; }
  .promise { align-self: flex-start; display: inline-flex; align-items: center; gap: 10px; margin-top: 28px; padding: 9px 16px; border-radius: 999px; background: var(--green-soft); color: var(--green); font-size: 18px; font-weight: 600; }
  .site { margin-top: 26px; font-size: 17px; color: var(--ink-3); }
  .shot { position: absolute; left: 610px; top: 64px; width: 880px; border: 1px solid var(--line); border-radius: 16px; box-shadow: 0 24px 60px rgb(0 0 0 / 0.12); overflow: hidden; background: var(--surface); }
  .shot img { display: block; width: 100%; }
</style>
</head>
<body>
  <div class="text">
    <div class="logo">${logo}</div>
    <h1>Votre recherche d'emploi, bien rangée.</h1>
    <p>Candidatures, démarches, CV et lettres, et le relevé à remettre${nbsp}: tout au même endroit.</p>
    <div class="promise">Vos données restent sur votre appareil</div>
    <div class="site">carnet.simonfontaine.com</div>
  </div>
  <div class="shot"><img alt="" src="data:image/png;base64,${editor.toString("base64")}"></div>
</body>
</html>`;
}

for (const lang of ["fr", "en"] as const) {
  test(`pictures in ${lang === "fr" ? "French" : "English"}`, async ({
    page,
  }) => {
    const say = (fr: string, en: string) => (lang === "fr" ? fr : en);
    await page.addInitScript(
      (lang) => localStorage.setItem("carnet-lang", lang),
      lang,
    );
    await page.setViewportSize(desktop);

    await test.step("the demo, and Claude through a key", async () => {
      await page.goto("/");
      await page
        .getByRole("region", {
          name: say("Mesure d'audience", "Audience measurement"),
        })
        .getByRole("button", { name: say("Refuser", "Decline") })
        .click();
      await page
        .getByRole("button", { name: say("Essayer la démo", "Try the demo") })
        .first()
        .click();
      await expect(
        page.getByText(
          say(
            "Vous explorez Carnet avec des données fictives.",
            "You are exploring Carnet with fictional data.",
          ),
        ),
      ).toBeVisible();
      await page.goto("/settings#assistant");
      await page
        .getByRole("button", {
          name: say("Utiliser une clé API directe", "Use a direct API key"),
        })
        .click();
      const row = page.locator("li").filter({
        has: page.getByRole("heading", {
          name: "Anthropic (Claude)",
          exact: true,
        }),
      });
      await row
        .getByRole("button", { name: say("Connecter", "Connect") })
        .click();
      await row
        .getByLabel(
          say("Clé API Anthropic (Claude)", "Anthropic (Claude) API key"),
        )
        .fill(`sk-ant-api03-${"x".repeat(40)}`);
      await row
        .getByRole("button", { name: say("Enregistrer", "Save") })
        .click();
      await expect(row.getByText(say("Utilisé", "In use"))).toBeVisible();
    });

    let today: Buffer | undefined;
    await test.step("Today, on a computer and a phone", async () => {
      await page.goto("/");
      today = await shoot(page, "today", lang);
      await page.setViewportSize(phone);
      await page.reload();
      await shoot(page, "today-phone", lang);
      await page.setViewportSize(desktop);
    });

    let editor: Buffer | undefined;
    await test.step("the editor, with the assistant's proposals", async () => {
      const store = await readStore(page);
      const applications = new Map(store.applications.map((a) => [a.id, a]));
      const cv = store.documents.find((d) => {
        const application = applications.get(d.applicationId ?? "");
        return (
          d.kind === "cv" &&
          !d.sentAt &&
          application?.offerUrl &&
          !application.offer
        );
      });
      if (!cv) throw new Error("The demo has no CV for an unread offer.");
      await page.goto(`/editor/${cv.id}`);
      const toggle = page.getByRole("button", {
        name: "Assistant",
        exact: true,
      });
      if ((await toggle.getAttribute("aria-pressed")) !== "true")
        await toggle.click();
      const aside = page.locator("aside").filter({
        has: page.getByRole("heading", { name: "Assistant", exact: true }),
      });
      await aside
        .getByRole("button", { name: say("J'ai compris", "Got it") })
        .click();
      await aside
        .getByRole("button", { name: say("Lire l'offre", "Read the offer") })
        .click();
      await aside
        .getByRole("button", { name: say("Enregistrer", "Save") })
        .click();
      await expect(
        aside
          .getByText(say("Résumé de l'offre enregistré", "Offer summary saved"))
          .first(),
      ).toBeVisible();
      await aside
        .getByLabel(say("Message à l'assistant", "Message to the assistant"))
        .fill(
          say(
            "Adapte ce CV à l'offre, s'il te plaît.",
            "Tailor this CV to the offer, please.",
          ),
        );
      await aside.getByRole("button", { name: say("Envoyer", "Send") }).click();
      await expect(
        page
          .getByText(
            lang === "fr"
              ? /modifications proposées, en bleu sur la page/
              : /proposed changes, in blue on the page/,
          )
          .first(),
      ).toBeVisible();
      editor = await shoot(page, "editor", lang);
    });

    await test.step("the record", async () => {
      await page.goto("/report");
      await shoot(page, "report", lang);
    });

    await test.step("the portfolio's two images", async () => {
      for (const [name, png] of [
        ["today", today],
        ["editor", editor],
      ] as const) {
        if (!png) throw new Error(`No ${name} screenshot.`);
        writeFileSync(
          at(`../portfolio/public/images/projects/carnet-${name}-${lang}.webp`),
          await encode(page, png, desktop.width * 1.5, desktop.height * 1.5),
        );
      }
    });

    if (lang === "fr" && editor) {
      const shot = editor;
      await test.step("og.png, in French", async () => {
        await page.goto("/about");
        await settled(page);
        const css = await page.evaluate(() =>
          [
            ...document.querySelectorAll<HTMLLinkElement>(
              'link[rel="stylesheet"]',
            ),
          ].map((link) => link.href),
        );
        const logo = await page
          .locator('header a[aria-label="Carnet"]')
          .evaluate((a) => a.outerHTML);
        // Served from Carnet's own address, so its fonts and styles load.
        await page.route("**/__og", (route) =>
          route.fulfill({
            contentType: "text/html",
            body: ogPage(css, logo, shot),
          }),
        );
        await page.setViewportSize({ width: 1200, height: 630 });
        await page.goto("/__og");
        await page.evaluate(() => document.fonts.ready);
        const png = await page.screenshot();
        await page.goto("/about");
        writeFileSync(
          at("public/og.png"),
          await encode(page, png, 1200, 630, "image/png"),
        );
      });
    }
  });
}
