/**
 * The editor's assistant with each provider: keys or sign-in in Réglages,
 * reading an offer, proposals on the page, decisions, history, paste mode.
 * Then the assistant beside every page: a follow-up drafted from Today.
 * The providers are mocked (mocks.ts): nothing is sent, nothing is spent.
 */
import type { Page } from "@playwright/test";
import { draft, expect, readStore, settled, startDemo, test } from "./fixtures";
import { type Call, documentState, lastUserText } from "./mocks";

// The service worker would answer some requests before the mocks could.
test.use({ serviceWorkers: "block" });

/** A provider's row in Réglages → Assistant. */
const providerRow = (page: Page, name: string) =>
  page
    .locator("li")
    .filter({ has: page.getByRole("heading", { name, exact: true }) });

/** Opens the editor's assistant panel (closed on a first visit). */
async function openAssistant(page: Page) {
  const toggle = page.getByRole("button", { name: "Assistant", exact: true });
  if ((await toggle.getAttribute("aria-pressed")) !== "true")
    await toggle.click();
  return page.locator("aside").filter({
    has: page.getByRole("heading", { name: "Assistant", exact: true }),
  });
}

const proposals = /modifications? proposées?, en bleu sur la page/;

/** Asks for changes, accepts them, says thanks. Returns the last request. */
async function exchange(page: Page, calls: Call[], provider: Call["provider"]) {
  const store = await readStore(page);
  await page.goto(`/editor/${draft(store, "cv").id}`);
  const aside = await openAssistant(page);
  await aside.getByRole("button", { name: "J'ai compris" }).click();
  await aside
    .getByLabel("Message à l'assistant")
    .fill("Adapte ce CV, s'il te plaît.");
  await aside.getByRole("button", { name: "Envoyer" }).click();
  await expect(page.getByText(proposals).first()).toBeVisible();
  await page.getByRole("button", { name: "Tout accepter" }).first().click();
  await aside.getByLabel("Message à l'assistant").fill("Merci !");
  await aside.getByRole("button", { name: "Envoyer" }).click();
  await expect(
    aside.getByText("Bien noté. Autre chose à revoir ?"),
  ).toBeVisible();
  const last = calls.filter((c) => c.provider === provider).at(-1);
  return { aside, body: JSON.stringify(last?.body) };
}

test("Anthropic: offer, proposals, decisions, history, paste mode", async ({
  page,
  calls,
}) => {
  const demo = await startDemo(page);
  const sent = () => calls.filter((c) => c.provider === "anthropic").at(-1);

  await test.step("Réglages: a key in the wrong field is caught", async () => {
    await page.goto("/settings#assistant");
    await page
      .getByRole("button", { name: /Utiliser une clé API directe/ })
      .click();
    const openai = providerRow(page, "OpenAI");
    await openai.getByRole("button", { name: "Connecter" }).click();
    await openai
      .getByLabel("Clé API OpenAI")
      .fill(`sk-ant-api03-${"y".repeat(40)}`);
    await openai.getByRole("button", { name: "Enregistrer" }).click();
    await expect(
      openai.getByText("ressemble à une clé Anthropic"),
    ).toBeVisible();
    await openai
      .getByLabel("Clé API OpenAI")
      .fill(`AQ.Ab8RN6${"y".repeat(35)}`);
    await openai.getByRole("button", { name: "Enregistrer" }).click();
    await expect(
      openai.getByText("ressemble à une clé Google Gemini"),
    ).toBeVisible();
    const anthropic = providerRow(page, "Anthropic (Claude)");
    await anthropic.getByRole("button", { name: "Connecter" }).click();
    // Single-provider expansion: opening Anthropic collapses OpenAI's form.
    await expect(openai.getByLabel("Clé API OpenAI")).toHaveCount(0);
    await anthropic
      .getByLabel("Clé API Anthropic (Claude)")
      .fill(`sk-ant-api03-${"x".repeat(40)}`);
    await anthropic.getByRole("button", { name: "Enregistrer" }).click();
    await expect(anthropic.getByText("Utilisé")).toBeVisible();
    await page.screenshot({
      path: test.info().outputPath("settings-ai.png"),
      fullPage: true,
    });
  });

  // A CV for an application whose offer was never read.
  const applications = new Map(demo.applications.map((a) => [a.id, a]));
  const cv = demo.documents.find((d) => {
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
  const aside = await openAssistant(page);

  await test.step("a first-use notice, with a cost estimate", async () => {
    // Full-width 50/50 thread switcher inside the editor assistant header.
    const docTab = aside.getByRole("radio", { name: "Ce document" });
    const searchTab = aside.getByRole("radio", { name: "Recherche" });
    const docBox = await docTab.boundingBox();
    const searchBox = await searchTab.boundingBox();
    expect(docBox && searchBox).toBeTruthy();
    if (docBox && searchBox) {
      expect(Math.abs(docBox.width - searchBox.width)).toBeLessThanOrEqual(2);
      expect(docBox.width).toBeGreaterThan(140);
    }

    await expect(aside.getByText("Avant de commencer")).toBeVisible();
    await expect(aside.getByText(/par message avec/).first()).toBeVisible();
    await aside.getByRole("button", { name: "J'ai compris" }).click();

    // Send button stays visibly solid (never transparent) when disabled and hovered.
    const sendBtn = aside.getByRole("button", { name: "Envoyer" });
    await expect(sendBtn).toBeDisabled();
    await sendBtn.hover({ force: true });
    const bg = await sendBtn.evaluate(
      (el) => getComputedStyle(el).backgroundColor,
    );
    expect(bg).not.toBe("rgba(0, 0, 0, 0)");

    // Inline Model Switcher switches models right from the composer without losing draft text.
    await aside.getByLabel("Message à l'assistant").fill("brouillon");
    const switcher = aside.getByRole("button", { name: "Choisir un modèle" });
    await switcher.click();
    await page.getByRole("button", { name: /Claude Sonnet 5\.5/ }).click();
    await expect(switcher).toContainText("Claude Sonnet 5.5");
    await expect(aside.getByLabel("Message à l'assistant")).toHaveValue(
      "brouillon",
    );
    await switcher.click();
    await page.getByRole("button", { name: /Claude Haiku 5\.5/ }).click();
    await expect(switcher).toContainText("Claude Haiku 5.5");
    await aside.getByLabel("Message à l'assistant").fill("");
  });

  await test.step("the offer is read with Anthropic's web fetch", async () => {
    await aside.getByRole("button", { name: "Lire l'offre" }).click();
    await expect(
      aside.getByText("Le résumé de l'offre est-il juste ?"),
    ).toBeVisible();
    await aside.getByRole("button", { name: "Enregistrer" }).click();
    await expect(
      aside.getByText("Résumé de l'offre enregistré").first(),
    ).toBeVisible();
    expect(
      calls.some(
        (c) =>
          c.provider === "anthropic" &&
          JSON.stringify(c.body?.tools ?? []).includes("web_fetch_20260318"),
      ),
    ).toBe(true);
  });

  await test.step("proposals, honest about the profile", async () => {
    await aside
      .getByLabel("Message à l'assistant")
      .fill("Adapte ce CV à l'offre, s'il te plaît.");
    await aside.getByRole("button", { name: "Envoyer" }).click();
    await expect(page.getByText(proposals).first()).toBeVisible();
    // The mocked answer adds a term the profile never mentions.
    await expect(
      aside.getByText(/Power BI.*ne figurent? nulle part/).first(),
    ).toBeVisible();
    await settled(page);
    await page.screenshot({
      path: test.info().outputPath("editor-proposals.png"),
    });
    const request = sent();
    const body = JSON.stringify(request?.body);
    expect(body, "no name in the request").not.toContain("John Doe");
    expect(body, "no e-mail").not.toContain("john.doe@");
    expect(body, "no website").not.toContain("johndoe");
    expect(
      request?.headers?.["anthropic-dangerous-direct-browser-access"],
    ).toBe("true");
    expect(documentState(request?.body), "the document is sent").toBeTruthy();
    expect(
      JSON.stringify(calls.filter((c) => c.provider === "anthropic")),
      "the room left on the page",
    ).toMatch(/\d cm left at the bottom/);
  });

  await test.step("pending editor proposals survive reload, then accept one and refuse the other", async () => {
    // Reload BEFORE deciding: pending proposals & blue highlights must re-hydrate cleanly.
    await page.reload();
    await settled(page);
    await expect(page.getByText(proposals).first()).toBeVisible();
    await expect(
      aside.getByRole("button", { name: /^Accepter : / }).first(),
    ).toBeVisible();

    await aside
      .getByRole("button", { name: /^Accepter : / })
      .first()
      .click();
    await aside
      .getByRole("button", { name: /^Refuser : / })
      .first()
      .click();
    await expect(aside.getByText("Acceptée").first()).toBeVisible();
    await expect(aside.getByText("Refusée").first()).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Annuler (Ctrl+Z)" }),
      "an accepted change can be undone",
    ).toBeEnabled();
    await expect
      .poll(async () => {
        const store = await readStore(page);
        return JSON.stringify(store.documents.find((d) => d.id === cv.id));
      })
      .toContain("· réseaux sociaux");
  });

  await test.step("the next message reports the decisions", async () => {
    await aside.getByLabel("Message à l'assistant").fill("Merci !");
    await aside.getByRole("button", { name: "Envoyer" }).click();
    await expect(
      aside.getByText("Bien noté. Autre chose à revoir ?"),
    ).toBeVisible();
    const told = lastUserText(sent()?.body);
    expect(told).toContain("Accepted:");
    expect(told).toContain("Refused:");
    // The call goes back as Claude streamed it, then its result.
    const history = JSON.stringify(sent()?.body?.messages);
    expect(history).toContain('"name":"propose_edits","input":{"edits":[{');
    expect(history).toContain('"type":"tool_result"');
    // The document is sent again only when it changed: with the change.
    if (told.includes("[Document (current state)]"))
      expect(told).toContain("· réseaux sociaux");
  });

  await test.step("the conversation survives a reload", async () => {
    await page.reload();
    await expect(
      aside.getByText("Bien noté. Autre chose à revoir ?"),
    ).toBeVisible();
  });

  await test.step("paste mode, with another AI", async () => {
    await aside.getByRole("button", { name: "Options de l'assistant" }).click();
    await page
      .getByRole("button", { name: "Copier-coller avec une autre IA" })
      .click();
    await aside.getByRole("button", { name: "Copier la demande" }).click();
    const request = await page.evaluate(() => navigator.clipboard.readText());
    expect(request).toContain("<carnet_state>");
    expect(request).toContain('"edits"');
    expect(request, "the shared writing rules").toContain(
      "Voice and anti-slop discipline",
    );
    expect(JSON.stringify(documentState({ request }))).toContain('"headline"');
    await aside
      .getByLabel("Réponse de l'IA")
      .fill(
        '```json\n{"message": "Une proposition avec « guillemets ».", "edits": [{"op": "set_text", "key": "headline", "text": "Chargé de « communication »", "reason": "Plus court.",}],}\n```',
      );
    await aside.getByRole("button", { name: "Lire la réponse" }).click();
    await expect(
      aside.getByText("Une proposition avec « guillemets »."),
    ).toBeVisible();
    await page.getByRole("button", { name: "Tout refuser" }).click();
  });
});

for (const { provider, name, key, replayed } of [
  {
    provider: "openai",
    name: "OpenAI",
    key: `sk-proj-${"x".repeat(40)}`,
    // The tool's result goes back, and OpenAI is asked to keep nothing.
    replayed: ["function_call_output", '"store":false'],
  },
  {
    provider: "gemini",
    name: "Google Gemini",
    key: `AQ.Ab8RN6${"x".repeat(35)}`,
    // The tool's result goes back with the model's thought signature.
    replayed: ["function_result", "c2lnbmF0dXJl"],
  },
] as const) {
  test(`${name}: a direct key, proposals, tool results replayed`, async ({
    page,
    calls,
  }) => {
    await startDemo(page);
    await page.goto("/settings#assistant");
    await page
      .getByRole("button", { name: /Utiliser une clé API directe/ })
      .click();
    const row = providerRow(page, name);
    await row.getByRole("button", { name: "Connecter" }).click();
    await row.getByLabel(`Clé API ${name}`).fill(key);
    await row.getByRole("button", { name: "Enregistrer" }).click();
    await expect(row.getByText("Utilisé")).toBeVisible();
    if (provider === "gemini") {
      await row.getByLabel("Modèle").selectOption("gemini-4-neon");
    }
    const { body } = await exchange(page, calls, provider);
    for (const part of replayed) expect(body).toContain(part);
    if (provider === "gemini")
      expect(body).toContain('"model":"gemini-4-neon"');
  });
}

test("OpenRouter: sign-in with PKCE, proposals, the cost shown", async ({
  page,
  calls,
}) => {
  await startDemo(page);
  await page.goto("/settings#assistant");
  const row = providerRow(page, "OpenRouter");
  await row
    .getByRole("button", { name: "Se connecter avec OpenRouter" })
    .click();
  await expect(page).toHaveURL(/\/settings#assistant$/);
  await expect(row.getByText("Utilisé")).toBeVisible();

  const auth = new URL(
    calls.find((c) => c.provider === "openrouter-auth")?.url ?? "about:blank",
  );
  expect(auth.searchParams.get("code_challenge_method")).toBe("S256");
  expect(
    auth.searchParams.get("code_challenge")?.length,
  ).toBeGreaterThanOrEqual(43);
  expect(auth.searchParams.get("state"), "a state").toBeTruthy();
  const traded = calls.find((c) => c.provider === "openrouter-keys")?.body;
  expect(traded?.code).toBe("test-code");
  expect(traded?.code_verifier?.length).toBeGreaterThanOrEqual(43);

  const { aside, body } = await exchange(page, calls, "openrouter");
  expect(body).toContain("function_call_output");
  expect(body).toContain('"store":false');
  await expect(
    aside.getByText(/≈\s*0,00\s*\$|<\s*0,01\s*\$/).first(),
    "the cost OpenRouter reports",
  ).toBeVisible();
});

test("beside every page: a follow-up from Today, drafted and copied", async ({
  page,
  calls,
}) => {
  await startDemo(page);
  await page.goto("/settings#assistant");
  await page
    .getByRole("button", { name: /Utiliser une clé API directe/ })
    .click();
  const row = providerRow(page, "Anthropic (Claude)");
  await row.getByRole("button", { name: "Connecter" }).click();
  await row
    .getByLabel("Clé API Anthropic (Claude)")
    .fill(`sk-ant-api03-${"x".repeat(40)}`);
  await row.getByRole("button", { name: "Enregistrer" }).click();
  await expect(row.getByText("Utilisé")).toBeVisible();

  await page.goto("/");
  await settled(page);
  const drawer = page.getByRole("complementary", { name: "Assistant" });

  await test.step("Today hands the follow-up to the assistant", async () => {
    // The demo's quiet application: sent weeks ago, no news since.
    await page
      .getByRole("listitem")
      .filter({ hasText: "Studio Pastel" })
      .getByRole("button", { name: "Rédiger une relance" })
      .click();
    await expect(drawer).toBeVisible();
    // The request waits for the notice to be read, then goes by itself.
    await drawer.getByRole("button", { name: "J'ai compris" }).click();
    await expect(drawer.getByText("Suivi de ma candidature")).toBeVisible();
    await expect(
      drawer.getByText("Studio Pastel · Chargé de projets événementiels"),
    ).toBeVisible();
    await expect(
      drawer.getByText(/Bien cordialement,\s*John Doe/),
    ).toBeVisible();
    await page.screenshot({ path: test.info().outputPath("drawer.png") });
  });

  await test.step("the request names no one", async () => {
    const request = calls.filter((c) => c.provider === "anthropic").at(-1);
    const body = JSON.stringify(request?.body);
    expect(body).toContain("<carnet_state>");
    expect(body).toContain("Studio Pastel");
    expect(body, "no name in the request").not.toContain("John Doe");
    expect(body, "no e-mail").not.toContain("john.doe@");
    expect(body, "no website").not.toContain("johndoe");
    expect(body, "no contact person").not.toContain("Claire Dubois");
  });

  await test.step("the message is copied, signed here, and logged in one click", async () => {
    await drawer.getByRole("button", { name: "Copier le message" }).click();
    const copied = await page.evaluate(() => navigator.clipboard.readText());
    expect(copied).toContain("Bonjour,");
    expect(copied).toMatch(/John Doe$/);
    await drawer.getByRole("button", { name: "Noter la relance" }).click();
    await expect(
      drawer.getByRole("button", { name: "Relance notée" }),
    ).toBeDisabled();
  });

  await test.step("read tool + action Review Card + HTTP 429 automatic retry", async () => {
    await drawer
      .getByLabel("Message à l'assistant")
      .fill("Vérifie les détails de Studio Pastel et ajoute un entretien.");
    await drawer.getByRole("button", { name: "Envoyer" }).click();
    await expect(
      drawer.getByText(/Consulté\s*:\s*Studio Pastel/).first(),
    ).toBeVisible();
    await expect(
      drawer.getByText(/Ajouter\s*:\s*Entretien · Studio Pastel/),
    ).toBeVisible();
    const acceptActionBtn = drawer.getByRole("button", {
      name: /^Accepter\s*:\s*Ajouter\s*:\s*Entretien/,
    });
    await acceptActionBtn.click();
    await expect(drawer.getByText("Acceptée").first()).toBeVisible();
    await expect
      .poll(async () => {
        const store = await readStore(page);
        const app = store.applications.find(
          (a) => a.company === "Studio Pastel",
        );
        return app?.events.some(
          (e) => e.kind === "interview" && e.note === "Entretien RH",
        );
      })
      .toBe(true);
    // The next message tells the assistant what was decided, then undone.
    let thanked = 0;
    const thank = async () => {
      await drawer.getByLabel("Message à l'assistant").fill("Merci !");
      await drawer.getByRole("button", { name: "Envoyer" }).click();
      await expect(
        drawer.getByText("Bien noté. Autre chose à revoir ?"),
      ).toHaveCount(++thanked);
      const request = calls.filter((c) => c.provider === "anthropic").at(-1);
      return lastUserText(request?.body);
    };
    expect(await thank()).toContain("Accepted actions:");

    // Undo reverts the Action Review Card cleanly back to pending (not "Refused"), so it can be accepted again.
    await page
      .locator('[popover="manual"] > div > div')
      .filter({ hasText: /Entretien · Studio Pastel/ })
      .getByRole("button", { name: "Annuler" })
      .click();
    await expect(acceptActionBtn).toBeVisible();
    await expect
      .poll(async () => {
        const store = await readStore(page);
        const app = store.applications.find(
          (a) => a.company === "Studio Pastel",
        );
        return app?.events.some(
          (e) => e.kind === "interview" && e.note === "Entretien RH",
        );
      })
      .toBe(false);
    const told = await thank();
    expect(told).toContain("Undone actions, pending again:");
    expect(told).not.toContain("Accepted actions:");
    await acceptActionBtn.click();
    await expect(drawer.getByText("Acceptée").first()).toBeVisible();
    await expect(
      drawer.getByRole("link", { name: "Ouvrir", exact: true }),
    ).toBeVisible();

    // Rate-limit 429 with Retry-After recovers automatically without failing the turn.
    await drawer.getByLabel("Message à l'assistant").fill("simuler 429");
    await drawer.getByRole("button", { name: "Envoyer" }).click();
    await expect(
      drawer.getByText("Réponse après nouvelle tentative."),
    ).toBeVisible({ timeout: 10_000 });

    // Create cover letter preserves its proposed title, and Undo reverts the CreateDoc card back to pending.
    await drawer
      .getByLabel("Message à l'assistant")
      .fill("Créer une lettre pour Studio Pastel.");
    await drawer.getByRole("button", { name: "Envoyer" }).click();
    const createDocBtn = drawer.getByRole("button", {
      name: "Créer le document",
    });
    await expect(createDocBtn).toBeVisible();
    await createDocBtn.click();
    await expect
      .poll(async () => {
        const store = await readStore(page);
        return store.documents.some(
          (d) =>
            d.kind === "letter" &&
            d.title === "Lettre – Studio Pastel (sur mesure)",
        );
      })
      .toBe(true);
    await page
      .locator('[popover="manual"] > div > div')
      .filter({ hasText: /Document créé/ })
      .getByRole("button", { name: "Annuler" })
      .click();
    await expect(createDocBtn).toBeVisible();
    await createDocBtn.click();
    await expect(
      drawer.getByRole("link", { name: "Ouvrir dans l'éditeur" }),
    ).toBeVisible();

    // A failed turn offers an inline Retry button that replays cleanly.
    await drawer
      .getByLabel("Message à l'assistant")
      .fill("simuler échec puis succès");
    await drawer.getByRole("button", { name: "Envoyer" }).click();
    const retryBtn = drawer.getByRole("button", { name: "Réessayer" });
    await expect(retryBtn).toBeVisible();
    await retryBtn.click();
    await expect(
      drawer.getByText("Réponse réussie après relance."),
    ).toBeVisible();

    // Persisted Action "Ouvrir" link, CreateDoc link, and DraftCard "Relance notée" survive reload.
    await page.reload();
    await settled(page);
    if ((await drawer.count()) === 0) {
      await page
        .getByRole("button", { name: "Assistant", exact: true })
        .click();
    }
    await expect(
      drawer.getByRole("link", { name: "Ouvrir", exact: true }),
    ).toBeVisible();
    await expect(
      drawer.getByRole("link", { name: "Ouvrir dans l'éditeur" }),
    ).toBeVisible();
    await expect(
      drawer.getByRole("button", { name: "Relance notée" }),
    ).toBeDisabled();
  });

  await test.step("cover letter PII is scrubbed and editor thread switcher works", async () => {
    const store = await readStore(page);
    const letter = draft(store, "letter");
    await page.goto(`/editor/${letter.id}`);
    const aside = await openAssistant(page);
    await expect(
      aside.getByRole("radio", { name: "Ce document" }),
    ).toHaveAttribute("aria-checked", "true");
    await aside
      .getByLabel("Message à l'assistant")
      .fill("Adapte cette lettre, s'il te plaît.");
    await aside.getByRole("button", { name: "Envoyer" }).click();
    await expect(page.getByText(proposals).first()).toBeVisible();
    const last = calls.filter((c) => c.provider === "anthropic").at(-1);
    const body = JSON.stringify(last?.body);
    expect(body, "no person name").not.toContain("John Doe");
    expect(body, "no recruiter name from letter header").not.toContain(
      "Claire Dubois",
    );
    if (letter.place) {
      expect(body, "no home city in place_and_date").not.toContain(
        `"place_and_date":"${letter.place}`,
      );
    }
    await page.getByRole("button", { name: "Tout refuser" }).click();
    // Switch to the shared job-search thread from inside the editor.
    await aside.getByRole("radio", { name: "Recherche" }).click();
    await expect(
      aside.getByText("Réponse après nouvelle tentative."),
    ).toBeVisible();
  });

  await test.step("profile tag edits via Review Card, and failed proposals show an error", async () => {
    await page.goto("/profile");
    await settled(page);
    const profileDrawer = page.getByRole("complementary", {
      name: "Assistant",
    });
    if ((await profileDrawer.count()) === 0) {
      await page
        .getByRole("button", { name: "Assistant", exact: true })
        .click();
    }
    await profileDrawer
      .getByLabel("Message à l'assistant")
      .fill("Retire Mailchimp des outils de Atelier Corail.");
    await profileDrawer.getByRole("button", { name: "Envoyer" }).click();
    await expect(
      profileDrawer.getByText("Profil consulté").first(),
    ).toBeVisible();
    await profileDrawer
      .getByRole("button", { name: /^Accepter\s*:\s*Chargé de communication/ })
      .click();
    await expect
      .poll(async () => {
        const store = await readStore(page);
        const exp = store.profile.sections.find((s) => s.id === "experience");
        const corail =
          exp?.kind === "entries"
            ? exp.entries.find((e) => e.id === "corail")
            : undefined;
        return corail?.tags;
      })
      .toEqual(["Canva", "InDesign", "Meta Business Suite"]);

    // Exhausted invalid proposals show a clear error instead of a blank turn,
    // and the next message still succeeds cleanly.
    await profileDrawer
      .getByLabel("Message à l'assistant")
      .fill("simuler proposition invalide");
    await profileDrawer.getByRole("button", { name: "Envoyer" }).click();
    await expect(
      profileDrawer.getByText(
        /L'assistant n'a pas réussi à formuler sa proposition/,
      ),
    ).toBeVisible();
    const thanks = profileDrawer.getByText("Bien noté. Autre chose à revoir ?");
    const before = await thanks.count();
    await profileDrawer.getByLabel("Message à l'assistant").fill("Merci !");
    await profileDrawer.getByRole("button", { name: "Envoyer" }).click();
    await expect(thanks).toHaveCount(before + 1);
  });

  await test.step("starters, and Escape closes it", async () => {
    await page.goto("/");
    await settled(page);
    const drawerAgain = page.getByRole("complementary", { name: "Assistant" });
    if ((await drawerAgain.count()) === 0) {
      await page
        .getByRole("button", { name: "Assistant", exact: true })
        .click();
    }
    await drawerAgain
      .getByRole("button", { name: "Nouvelle conversation" })
      .click();
    await drawerAgain
      .getByRole("button", { name: "Que faire maintenant ?" })
      .click();
    await expect(
      drawerAgain.getByText("Trois choses cette semaine"),
    ).toBeVisible();
    await drawerAgain.getByLabel("Message à l'assistant").press("Escape");
    await expect(drawerAgain).toHaveCount(0);
    await expect(
      page.getByRole("button", { name: "Assistant", exact: true }),
    ).toHaveAttribute("aria-pressed", "false");
  });
});
