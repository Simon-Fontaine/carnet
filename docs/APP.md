# Carnet: decisions

Carnet is a free web app at **carnet.simonfontaine.com** for running a job
search. The portfolio stays Simon's personal site. Each decision below says
what was chosen, why, and what was rejected.

## 1. One repository: two apps and a shared package

`apps/portfolio` (Next.js, static, simonfontaine.com), `apps/carnet` (a static
single-page app, carnet.simonfontaine.com) and `packages/core` (the profile
format, the CV and letter templates, design tokens, icons), as npm
workspaces. Two Vercel projects deploy the same repository, each from its own
Root Directory. Carnet's own origin keeps its storage apart from the
portfolio's.

*Rejected:* two repositories (the format and the templates would drift, and
one change would need two pull requests); Turborepo or Nx (tooling for two
apps); publishing the core to npm (versioning ceremony for two consumers).

## 2. Carnet is plain static files

No server ever touches a visitor's data, so Carnet is a Vite and React
single-page app: native layered CSS Modules (`@layer`, OKLCH custom properties,
CSS nesting), a small router over the History API, a store of module state read
through `useSyncExternalStore`, and a hand-written service worker. A library
comes in only where it clearly beats custom code:

- the browser's Popover API for every floating panel (top layer, click
  outside, Escape, focus return), placed by `@floating-ui/dom`, which stays
  right on the editor's scaled page, where CSS anchor positioning ignores the
  transform;
- `@dnd-kit` to reorder by drag and drop or with the keyboard;
- zod for every schema;
- the native `<dialog>` for dialogs.

*Rejected:* Next.js (a static export still inlines bootstrap scripts, which
rules out a strict CSP without per-request nonces, and nonces need a server;
pages for ids that exist only in the visitor's browser cannot be pre-built);
Tailwind CSS and `tailwind-merge` (modern native CSS — `@layer`, custom
properties, CSS nesting, `color-mix()` — plus CSS Modules give deterministic
cascade order, automatic per-route CSS code-splitting and zero styling
dependencies); react-router (a dependency for a dozen routes); zustand (it
would replace fifteen lines); Base UI and Radix (their portals and layering
fight native dialogs and the top layer, for more weight); vite-plugin-pwa and
Workbox (a large toolchain for one app shell).

## 3. Offline

After a first visit, the service worker (`sw.js`) keeps the app's files and
every page works offline. The build gives it its file list and version
(`vite.config.ts`). A new version waits until the visitor chooses to update
or closes every Carnet tab, so a page never runs with half its files
replaced. The landing page's screenshots are not in that list: each is kept
once shown, so a visitor stores only the language and theme they saw. The
link preview stays out.

## 4. The contract: profile JSON, version 1

One documented, versioned format for a person's profile, defined once with
zod in `packages/core`: the types, the validation and the generated JSON
Schema come from the same source. Sections are flexible: *entries* (jobs,
studies, projects, anything with dates and bullets), *skills* (groups of
keywords) and *text*. Translatable texts are maps keyed by any BCP-47
language code (`Record<Lang, string>`), and a profile may declare its active
`languages`; built-in CV and letter labels cover French, English, Dutch and
German, with `Intl` formatting for any other language. The portfolio reads
`profile.json` in this format; what only the website needs (screenshots,
page copy) sits next to it in `site.json`. Details in
[packages/core/README.md](../packages/core/README.md).

*Rejected:* fixed sections tailored to one person; a hand-written JSON Schema
(it drifts from the code).

## 5. Storage: IndexedDB, one versioned document

A visitor's data is one JSON document (applications, activities, documents,
profile, settings) plus files stored by SHA-256, both in IndexedDB. Its zod
schema (`lib/types.ts`) defines the types, and whatever is read back, from
IndexedDB or from a file, goes through it. The assistant's conversations and
AI keys have their own stores and are never exported. `localStorage` holds
preferences only. Carnet asks for persistent storage
(`navigator.storage.persist()`) and shows the answer. Open tabs stay in step
through `BroadcastChannel`.

Every change goes through a synchronous action (`lib/actions.ts`): the store
shows it at once, saves it in the background and can undo it.

*Rejected:* `localStorage` for data (small, synchronous); one store per entity
(not needed at this size; one document keeps export, sync and undo simple);
OPFS (visitors cannot see or copy those files).

## 6. Durability: backups, reminders

Every browser: a backup in one click, as a single ZIP file (`carnet.json` and
the files in readable folders), a restore that can be undone, and a reminder
when the last backup is more than a week old. Chrome and Edge: an optional
automatic backup to a folder (File System Access API) receives `carnet.json`
and the files a moment after every change, plus one dated copy per day (30
kept). Carnet asks again for access when the browser drops it, never
overwrites a folder changed elsewhere, and picks up the data from the folder
on another computer.

Settings tells it in one card, *Your data*, read top to bottom: everything
is in this browser; clearing the browser's data deletes what isn't backed up;
the backup file is the one way to keep it or move it to another device; the
folder is the automatic version. Whether the browser may empty Carnet to free
space (persistent storage) is one line, with a button when it may. The
profile alone, for a website, is exported from the Profile page.

*Rejected:* cloud sync (it needs accounts and a server).

## 7. PDFs: the browser prints a dedicated view

`/print/<id>` shows only the sheets: `@page` A4 with zero margins (the browser
has no room left for its headers and footers), the document's own margins
inside each page, and `document.title` set to the file name
(`Prenom_Nom_CV_FR`). The typography is the editor's: selectable text, no
ligatures or hyphenation, real links. A short guide shows until the first
print, then stays behind *Help*; browsers other than Chrome and Edge get a
note that their PDF may differ from the screen.

A document takes as many pages as it needs, and one that fits stays one page.
Carnet places the page breaks itself (`lib/paginate.ts`), so the editor, the
print view and the PDF agree: a page starts only with a whole block (a
section, an entry, a skill line, a paragraph), a heading stays with the block
after it, the closing with the signature, and every page keeps the sheet's
margins. On screen a break is a margin that moves the block to the next
sheet; printed, it is a page break. The editor flags a block longer than a
page.

*Rejected:* PDF libraries in the browser (weaker text layout, heavy);
rendering on a server (no server touches user data); the browser's own page
breaks (the editor could not show where they fall); one element per sheet
(the document is one flow of editable text).

## 8. Sent documents are frozen

*Mark as sent* stores a snapshot of the document's content, the profile it
used and the template version, so it prints the same later. The PDF actually
sent can be attached to the application. Templates are versioned in code, and
older versions stay.

## 9. One template

"Classique", with an accent colour and an optional photo. Each document keeps
its own colour; *Settings* holds the favourites offered in the editor and the
default for a new document.

*Rejected:* a second template now (not clearly worth it before people use the
first one).

## 10. The job-search record

One "Relevé de recherche d'emploi" / "Job search record" for everyone, with an
editable header (name, subtitle, employment service, registration number,
registered since) and a period. It covers what employment services usually
ask for without being branded for one agency. It prints from
`/print/report` or downloads as an Excel file.

## 11. Public CVs on the portfolio

The portfolio renders the public CV at `/fr/cv` and `/en/cv` from
`profile.json`, with the shared template and a short selection in
`site.json`. The two PDFs are printed from those pages and committed. The
build fails if a PDF contains a `tel:` link, and warns when a PDF is not one
page or is older than `profile.json` or `site.json`.

*Rejected:* generating the PDFs during the Vercel build (headless Chrome: slow
and fragile); printing them from Carnet (a second copy of the public layout
to keep in step).

## 12. First visit and demo

`/` shows the landing page until the visitor starts, then Today; `/about`
always shows the landing page. `/welcome` offers four ways to start: *Create
my profile* (a short guided form), *Import my existing CV* (pasted text that
an AI files into the profile, checked before saving), *Try the demo*, or
*Restore a backup*. The language follows the browser's and switches from the
header. The demo's data is fictional (John Doe's job search, its dates
following today's), clearly labelled, and cleared in one click.

Once started, and once the analytics question is answered, a six-stop tour
points at the navigation: the profile, applications, documents, Today, the
assistant, backups. One card at a time with Back, Next, Skip and "2 / 6",
placed with `@floating-ui/dom`; it never moves the visitor. It is not a
popover, so a click elsewhere doesn't end it. Finished or skipped, it stays
so (a preference); Settings plays it again.

*Rejected:* a tour library (driver.js, Shepherd): a few dozen lines over
what Carnet already has do the same.

## 13. AI assistant

Requests go straight from the browser to the provider the visitor chose;
Carnet has no server. All four accept requests from a browser (checked: CORS
preflights).

- **OpenRouter**, the main option: *Sign in with OpenRouter* (OAuth PKCE, no
  backend). The key it issues has a spending limit the visitor can change.
- **Anthropic** (Messages API), **OpenAI** (Responses API) and **Google
  Gemini** (Interactions API), each with a key. Google AI Studio has a free
  tier: paid data terms apply in the EEA, Switzerland and the UK, and
  elsewhere Google may use what it receives. Carnet says so.
- **Copy and paste** with any AI, which is how a subscription can be used.
- **Not offered:** "Sign in with ChatGPT" is reserved for approved apps and
  local open-source tools, which a public static web app is not. Claude and
  Gemini subscriptions cannot pay for API use by other apps: Carnet says so
  and points to copy and paste.

Keys stay in this browser (IndexedDB), or in this tab only
(`sessionStorage`), never in a backup. One unified assistant
(`src/ai/assistant.tsx`, `src/ai/frame.tsx`) serves both the document editor
and every workspace page. In the editor, a header switch moves between the
document's own thread (`doc.id`) and the workspace thread (`@carnet`).

The assistant uses a two-tier zod-validated tool model (`src/ai/tools.ts`):

- **On-demand read tools** (`get_application`, `get_document`, `get_profile`,
  `list_activities`): executed locally through the privacy firewall
  (`src/ai/privacy.ts`) whenever the model needs full details beyond the lean
  workspace index.
- **Terminal proposal tools** (`propose_edits`, `create_document`,
  `propose_actions`, `propose_profile_edits`, `draft_message`): nothing
  mutates silently. Every proposal renders as a Review Card (or in blue on
  the editor's A4 page) where the visitor accepts or refuses each item, with
  Undo on every accepted change. Destructive deletions (`delete_*`) and
  marking an application as sent (`markSent`, which freezes documents and
  attaches PDFs) remain manual actions.

Every outbound request passes through `src/ai/privacy.ts`: the assistant
never receives the visitor's name, contact details, home city or photo, an
application's contact person or private notes, event or activity places, or
attached files. Cover-letter headers (`recipient`, `greeting`, `place`) are
anonymized into `{{contact}}` and `{{city}}` placeholders on the way out and
restored strictly on the device; drafted messages come back signed
`{{name}}` and can be logged as a follow-up in one click. CV import explicitly
warns that pasted CV text goes to the chosen provider and offers a one-click
local helper to strip e-mail addresses and phone numbers before sending.

Transport (`src/ai/llm.ts`, `src/ai/chat.ts`) handles HTTP 429 and 5xx with
abortable exponential backoff (honouring `Retry-After`), verifies SSE stream
completion across all four providers, and enforces the first-use consent
notice before any outbound AI request.

A job offer can be read directly from the editor, from the application's
page (`src/ai/offer-card.tsx`), or by pasting a link in chat, using the
provider's own web-fetch tool (`web_fetch_20260318` on Claude, OpenRouter's
`web_fetch`, Gemini's `url_context`; with OpenAI, or when a site blocks it,
the visitor pastes the text), summarised, and saved once confirmed. Its text
is treated as data only. Each provider is one module, loaded on demand, over
the same `fetch` and stream reader.

*Rejected:* silent AI mutations or AI deletions (a wrong guess would go
unnoticed in a job search); free-text edits; reading offers through a proxy
of Simon's; Anthropic's SDK (408 kB, cached offline by every visitor, for one
streamed request).

## 14. Security

A strict CSP from `apps/carnet/vercel.json` (`script-src 'self'`,
`style-src 'self'`, `connect-src` limited to `'self'` and the four providers,
`object-src 'none'`, `base-uri 'none'`, `form-action 'self'`,
`frame-ancestors 'none'`) with the usual security headers; `vite preview` and
the e2e checks serve the same. No `dangerouslySetInnerHTML`: imported or
pasted text always renders as text. Links are limited to `https:`, `http:`,
`mailto:` and `tel:`, and every import goes through the zod schemas.

## 15. Opt-in audience measurement

The same consent as the portfolio, from one module in core
(`@carnet/core/consent`): Vercel Web Analytics loads only after the visitor
accepts in the consent card. Global Privacy Control counts as a refusal, the
choice sits in `localStorage`, and there are no cookies. Before a page view
leaves, its URL becomes a known path: ids turn into placeholders
(`/applications/[id]`, `/editor/[id]`, `/print/[id]`), anything else into
`/[not-found]`, and the query string and hash are dropped.

*Rejected:* analytics without consent; cookies; sending any content or id.

## 16. Languages and URLs

Interface copy lives in typed JSON catalogs (`apps/carnet/src/locales/en.json`
and `fr.json`), verified at compile time for exact key and shape parity
(`src/locales/index.ts`). Non-fallback locales are lazy-loaded chunks
precached by the service worker for offline use. Plurals go through
`Intl.PluralRules` (`tPlural`), inline rich elements through a CSP-safe
`<RichText>` component (no `dangerouslySetInnerHTML`), dates/numbers/sorting
through native `Intl.*`, and French strings automatically receive French
no-break spacing.

Content languages are decoupled from the interface language: a profile and
each document can use any BCP-47 language tag, with built-in document labels
and pickers for French, English, Dutch and German. Application channels are
stored as canonical slugs rendered in the active language. URLs stay English
in every language (`/applications`, `/settings#backup`): one address per
page.

*Rejected:* heavy third-party i18n frameworks (zero dependencies needed when
TypeScript, Vite code-splitting and `Intl.*` cover everything); French and
English URLs (two routes for every page, and addresses that change with the
language).

## 17. The landing page's pictures

The landing page shows real screenshots of the demo, made by
`npm run screens -w carnet` (the production build, the AI mocked) in French
and English, light and dark, on a computer and a phone. The page picks the
ones matching the current theme, and swaps them when the theme changes. The
service worker keeps only the ones shown, since a visitor needs one language
and one theme. The same run makes `og.png` and the portfolio's Carnet images.

*Rejected:* hand-made mock-ups (they drift from the real interface); one set
of pictures for both themes (a light screenshot glares on a dark page).

## 18. License

GNU Affero General Public License v3.0 (`AGPL-3.0-only`, see `LICENSE`). A
modified or hosted version must stay open source under AGPL-3.0 and keep the
copyright and attribution notices.

*Rejected:* MIT (it allows closed hosted copies that never share their
changes).
