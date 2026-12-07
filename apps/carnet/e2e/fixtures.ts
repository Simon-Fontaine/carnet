/**
 * What every check starts from: a fresh browser context in which requests
 * outside the app are blocked and fail the test, the AI providers answer from
 * mocks.ts, a page error or a Content Security Policy report fails the test
 * too, and the guided tour stays away unless asked for. Plus small helpers
 * to reach Carnet's data in IndexedDB.
 */
import { test as base, expect, type Page } from "@playwright/test";
import type { Doc, Store } from "../src/lib/types";
import { type Call, mockProviders } from "./mocks";

export { expect };

export const test = base.extend<{ calls: Call[]; tour: boolean }>({
  /** Whether the first visit's guided tour starts: only in its own check. */
  tour: [false, { option: true }],
  /** The requests the mocked providers received, in order. */
  // biome-ignore lint/correctness/noEmptyPattern: Playwright reads a fixture's dependencies from this pattern.
  calls: async ({}, use) => {
    await use([]);
  },
  context: async ({ context, calls, baseURL, tour }, use) => {
    const origin = new URL(baseURL ?? "http://localhost").origin;
    const problems: string[] = [];
    if (!tour)
      await context.addInitScript(() => {
        try {
          localStorage.setItem("carnet-tour", "done");
        } catch {}
      });
    await context.route(
      (url) => url.origin !== origin,
      (route) => {
        problems.push(`request outside the app: ${route.request().url()}`);
        return route.abort();
      },
    );
    // Added last, so they answer before the block above.
    await mockProviders(context, (call) => calls.push(call));
    context.on("page", (page) => {
      page.on("pageerror", (error) => {
        problems.push(`page error: ${error.message}`);
      });
      page.on("console", (message) => {
        const text = message.text();
        if (
          message.type() === "error" &&
          text.includes("status of 429") &&
          calls.some((c) => c.simulated429)
        )
          return;
        if (
          message.type() === "error" ||
          /Content Security Policy|Refused to/.test(text)
        )
          problems.push(`console ${message.type()}: ${text}`);
      });
    });
    await use(context);
    expect(problems, "no request outside the app, no page error").toEqual([]);
  },
});

/** Carnet's data, as saved in IndexedDB. */
export const readStore = (page: Page): Promise<Store> =>
  page.evaluate(
    () =>
      new Promise<Store>((resolve, reject) => {
        const open = indexedDB.open("carnet");
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const db = open.result;
          const get = db.transaction("data").objectStore("data").get("store");
          get.onerror = () => reject(get.error);
          get.onsuccess = () => {
            db.close();
            resolve(get.result);
          };
        };
      }),
  );

/** Replaces Carnet's data: the app reads it on the next page load. */
export const writeStore = (page: Page, store: Store): Promise<void> =>
  page.evaluate(
    (value) =>
      new Promise<void>((resolve, reject) => {
        const open = indexedDB.open("carnet");
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const db = open.result;
          const tx = db.transaction("data", "readwrite");
          tx.objectStore("data").put(value, "store");
          tx.onerror = () => reject(tx.error);
          tx.oncomplete = () => {
            db.close();
            resolve();
          };
        };
      }),
    store,
  );

/** Declines audience measurement: the card shows on a first visit. */
export async function dismissConsent(page: Page) {
  await page
    .getByRole("region", { name: "Mesure d'audience" })
    .getByRole("button", { name: "Refuser" })
    .click();
}

/** Opens Carnet with its fictional demo data, and returns that data. */
export async function startDemo(page: Page): Promise<Store> {
  await page.goto("/");
  await dismissConsent(page);
  await page.getByRole("button", { name: "Essayer la démo" }).first().click();
  await expect(
    page.getByText("Vous explorez Carnet avec des données fictives."),
  ).toBeVisible();
  return readStore(page);
}

/** The demo's first CV or letter still in preparation (not sent: editable). */
export function draft<K extends Doc["kind"]>(
  store: Store,
  kind: K,
): Extract<Doc, { kind: K }> {
  const doc = store.documents.find(
    (d): d is Extract<Doc, { kind: K }> => d.kind === kind && !d.sentAt,
  );
  if (!doc) throw new Error(`No ${kind} in preparation in the data.`);
  return doc;
}

/**
 * Resolves once the page is ready to be measured: Carnet has read its data
 * and drawn the page (it renders nothing before, and a spinner while a page
 * loads), fonts are in, and nothing has changed for `ms` (pages laid out).
 * Stops waiting after 5 s.
 */
export const settled = (page: Page, ms = 250) =>
  page.evaluate(async (ms) => {
    let changed = performance.now();
    const observer = new MutationObserver(() => {
      changed = performance.now();
    });
    observer.observe(document.body, {
      subtree: true,
      childList: true,
      attributes: true,
      characterData: true,
    });
    const until = performance.now() + 5000;
    while (performance.now() < until) {
      const drawn =
        document.querySelector("#root > *") &&
        !document.querySelector("[data-spinner]");
      if (
        drawn &&
        document.fonts.status === "loaded" &&
        performance.now() - changed >= ms
      )
        break;
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    observer.disconnect();
  }, ms);
