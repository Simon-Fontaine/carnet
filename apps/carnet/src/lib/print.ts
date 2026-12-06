/**
 * PDFs are made by the browser's own "Save as PDF": nothing is sent
 * anywhere. Chrome and Edge give exactly the intended result (A4 pages, no
 * headers or footers, selectable text, clickable links); other browsers
 * may add their own margins and headers, so Carnet says so.
 */

interface Brands {
  userAgentData?: { brands?: { brand: string }[]; mobile?: boolean };
}

/** Chrome, Edge and the other Chromium browsers, on a computer. */
export function printsLikeChrome(): boolean {
  const data = (navigator as Navigator & Brands).userAgentData;
  if (data?.brands)
    return (
      !data.mobile &&
      data.brands.some((b) =>
        /Chromium|Google Chrome|Microsoft Edge/.test(b.brand),
      )
    );
  const ua = navigator.userAgent;
  return (
    /Chrome\/|Edg\//.test(ua) && !/Mobile|Android|CriOS|FxiOS|Firefox/.test(ua)
  );
}

export type BrowserName = "chrome" | "firefox" | "safari" | "other";

export function browserName(): BrowserName {
  const ua = navigator.userAgent;
  if (/Firefox\//.test(ua)) return "firefox";
  if (/Chrome\/|Edg\/|CriOS/.test(ua)) return "chrome";
  if (/Safari\//.test(ua)) return "safari";
  return "other";
}

/**
 * Page margin boxes (Chrome 131+): a footer on every page of the report.
 * Set through the CSS object model, which the Content Security Policy allows.
 */
export function setPageFooter(left: string, right: string) {
  const css = (text: string) =>
    `"${text.replace(/["\\]/g, (c) => `\\${c}`).replace(/\n/g, " ")}"`;
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(
    `@page report {
      @bottom-left { content: ${css(left)}; font: 7pt "Source Sans 3", Arial, sans-serif; color: #666; }
      @bottom-right { content: ${css(right)} counter(page) " / " counter(pages); font: 7pt "Source Sans 3", Arial, sans-serif; color: #666; }
    }`,
  );
  document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
  return () => {
    document.adoptedStyleSheets = document.adoptedStyleSheets.filter(
      (s) => s !== sheet,
    );
  };
}

/** Print once the document's fonts are there (otherwise a fallback font prints). */
export async function printWhenReady() {
  await document.fonts.ready;
  await new Promise((resolve) =>
    requestAnimationFrame(() => requestAnimationFrame(resolve)),
  );
  window.print();
}
