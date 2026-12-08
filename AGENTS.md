# AGENTS.md

How to work on this repository, for people and coding agents alike. The
[README](README.md) says what is here and how to run it,
[docs/APP.md](docs/APP.md) why Carnet is built the way it is, and
[docs/GIT.md](docs/GIT.md) how changes reach `main`.

## The repository

```text
apps/portfolio     simonfontaine.com: Next.js 16, static
apps/carnet        carnet.simonfontaine.com: Vite, React 19, offline PWA
  src/pages/       one file, or one folder with page.tsx, per page
  src/components/  what several pages use (ui.tsx, overlays.tsx, shell.tsx…)
  src/lib/         data, store, actions, storage, backup, sync, dates, pages
  src/locales/     typed UI catalogs (en.json, fr.json), lazy-loaded chunks
  src/ai/          the unified assistant: privacy firewall, tools, providers,
                   prompts, edits, review cards, offer reader, CV import
  e2e/             Playwright checks, AI mocks, the screenshot script
  sw.js            the service worker, completed by vite.config.ts
  vercel.json      CSP and headers, also served by `vite preview`
packages/core      @carnet/core: profile format, templates, tokens, icons, consent
docs/              APP.md (decisions), GIT.md (branches, commits, releases)
```

## Principles

- **Local-first.** A visitor's data stays in their browser. All that leaves
  is what they send to the AI provider they chose, and, with their consent,
  anonymous page paths. An AI request carries only what the task needs, never
  their name or contact details. Nothing gets a server, an account or a
  backend.
- **Offline.** Every page works offline after a first visit. The service
  worker caches every built file in advance except those `vite.config.ts`
  leaves out (source maps, `.woff`, `og.png`, and the landing page's
  screenshots, which it keeps once shown).
- **Strict CSP.** No inline script, no `<style>` element, no `eval`, no
  `dangerouslySetInnerHTML`. Links go through `isSafeLink`
  (`@carnet/core/format`). The only outside origins are the four AI providers
  in `connect-src`; another one is a decision for docs/APP.md first.
- **Few dependencies.** Use the platform first (Popover API, `<dialog>`,
  IndexedDB, File System Access, `Intl`), then a few lines of our own. A
  library comes in only when it is battle-tested and clearly better than what
  we would write (zod, `@floating-ui/dom`, `@dnd-kit`), and docs/APP.md
  records it with what was rejected.
- **No tech debt.** V1 is clean and stays clean: no dead code, no TODO, no
  commented-out code, no `any`, no shim or redirect for something never
  released. Fix causes, not symptoms. Delete what nothing uses. A lint
  suppression says why on the same line.

## Code

- TypeScript in strict mode, ES modules, React 19 function components. Biome
  formats and lints (`npm run format`); follow its output.
- **Files** are kebab-case English. A page lives in `src/pages/<page>/`, with
  `page.tsx` and its own parts next to it; code used by several pages goes to
  `src/components` (UI) or `src/lib` (no UI).
- **URLs are English** in both languages: `/applications`, `/editor/:id`,
  `/settings#backup`. A new route goes in `src/app.tsx` and in
  `src/lib/consent.ts`, so analytics sees a known path and never an id.
- **Types come from schemas.** Data shapes are zod schemas
  (`packages/core/src/schema.ts`, `apps/carnet/src/lib/types.ts`), and types
  are inferred from them, never written twice. Whatever comes from storage, a
  file or an AI goes through a schema.
- **The store is synchronous.** State lives in `src/lib/store.ts`, read with
  `useStore()`. Every change is an action in `src/lib/actions.ts`: it updates
  the store at once, saving follows in the background, and it throws on wrong
  input. Only actions that read a file or replace everything are async. No
  component writes to IndexedDB.
- **Strings live in typed locale catalogs** (`apps/carnet/src/locales/en.json`
  and `fr.json`), accessed via `t("key")`, `tPlural("key", count)` (using
  `Intl.PluralRules`), and `<RichText id="key" tags={...} />` (CSP-safe, never
  `dangerouslySetInnerHTML`). `src/locales/index.ts` verifies key and shape
  parity at compile time. Write both languages and check both. A document and
  profile have their own content languages (`Record<Lang, string>`, FR/EN/NL/DE
  built in plus any BCP-47 tag), independent of the interface's.
- **Errors** carry a message the visitor can read, in both languages; the UI
  shows them with `toastError`.
- **Comments say why**, in a sentence or two; the code says what. A file
  opens with a short note on its role when that isn't obvious. No history in
  comments ("used to…", "now…").

## Design and UI

- **Tokens & layers.** Styles are native layered CSS (`@layer reset, tokens, base, core, primitives, features;`) with co-located `*.module.css` files; every CSS Module opens with that `@layer` order line so chunk ordering never changes specificity. Colours and shadows come from `packages/core/src/tokens.css`, light and dark, each text colour AA on its background (`var(--surface)`, `var(--ink-2)`, `var(--line)`, `var(--accent-soft)`…). No raw colour in a component: a new colour is a token, in both themes. No `!important`: use `@layer` ordering, or unlayered rules for `[hidden]`, print, coarse-pointer anti-zoom and `prefers-reduced-motion`.
- **Scales.** Carnet's text sizes, line heights and radii live in `apps/carnet/src/styles.css` (`--text-xs` through `--text-6xl`, `--radius-xs` 5 px, `sm` 6, `md` 8, `lg` 12, `xl` 16) on a 4 px spacing grid. Documents are the exception: CVs, letters and the record are set in exact points and millimetres, and their PDFs must not move.
- **Concentric radii.** A rounded element inside another follows `inner = outer − padding − border`, on the scale: `--radius-md` with a 1 px border and 2 px padding (8 − 2 − 1) gives children `--radius-xs`. When the padding is at least the outer radius (a card with 16 px padding), the formula gives zero or less, and the child keeps its normal control radius rather than turning square. Cards and floating panels use `--radius-lg`, dialogs `--radius-xl`.
- **One page width.** Page content sits in `max-width: 75rem` (1200 px) with `1rem` / `1.5rem` / `2.5rem` horizontal padding: the app's pages (`Page` in `shell.tsx`), the public pages (`PublicFrame`), notices and the print bar. A page may narrow its own text column inside it. The editor takes the full width.
- **Type.** Figtree for the interface, Bricolage Grotesque for display
  headings, Source Sans 3 for documents. In French, a no-break space
  (U+00A0) goes before `: ; ! ?` and `»`, and after `«`. `t()`, `tPlural()`
  and `typeset()` put it there automatically: write ordinary spaces in
  `fr.json`. Anywhere else (JSON outside locales, the link preview, a
  constant outside `t()`), type U+00A0 yourself.
  French quotes are « », English quotes "". Apostrophes stay straight.
  Dates and numbers go through the helpers (`src/lib/dates.ts`,
  `@carnet/core/format`), never hand-built.
- **Desktop and mobile parity.** Every feature works on a phone as on a
  computer: the layout adapts, nothing disappears. Targets are at least
  24 px. No horizontal scroll at 390 px. Before calling a UI change done,
  look at it at both widths, in both themes and both languages.
- **Accessible by default.** Real buttons and links, a label on every field,
  `aria-pressed` or `aria-expanded` on toggles, visible focus, and motion that
  respects `prefers-reduced-motion`.

## Tone and copy

The interface, the portfolio and the docs follow the same rules.

- **Concise, direct, human.** Say what the visitor gets or has to do, in as
  few words as it takes. French says "vous". English uses sentence case.
- **Don't over-explain.** No hint that repeats its label, no paragraph where a
  sentence does, no instructions for the obvious.
- **No noise.** No badge, count or status that repeats what the page already
  shows, no tooltip that repeats its button, no technical detail the visitor
  can't act on.
- **Empty states** say what will appear there and offer the next step.
- **Errors** say what happened and what to do, without blame or jargon.
- **Both languages** say the same thing, each written naturally, not word for
  word.

## Privacy

The repository is public. No real data goes in: no names of employers or
contacts from a job search, no e-mail address but the public one, no phone
number, no letter, no backup, no `.env*`. Examples use neutral names (Acme,
the demo's John Doe, `example.com`), tests use the demo or their own
fixtures, and screenshots come from the demo only. Before a push, read
`git log origin/main..HEAD` and `git diff origin/main...HEAD`.

## Checks

Run them once a change is complete, not after every step:

```sh
npm run format && npm run lint && npm run typecheck
npm run build          # both apps; the portfolio runs check-cv first
npm run test:e2e       # Carnet in Chrome, port 4312
```

- **e2e.** `apps/carnet/e2e` builds Carnet, serves it with the production CSP
  and drives the installed Chrome. The AI is mocked (`mocks.ts`), and any
  request leaving the machine, page error or CSP report fails the test.
  Extend an existing spec rather than writing a one-off script. Wait with
  `settled(page)`: Carnet shows nothing for a moment while IndexedDB loads.
  Panels remember whether they are open, so check `aria-pressed`, not
  visibility.
- **Screenshots.** `npm run screens -w carnet` remakes the landing page's
  pictures, `og.png` and the portfolio's Carnet images from the demo. Run it
  last, once the interface is final, and commit the images on their own.
- **Public CVs.** Reprint `apps/portfolio/public/cv/*.pdf` only when the
  profile or `site.json` changes (README, "Updating the portfolio").
- **Git.** One branch per change, Conventional Commits, squash merge, a tag
  and a CHANGELOG entry per release (docs/GIT.md). Never commit to `main`.

## Local environment

- Ports: portfolio 3000, Carnet 4310 (dev), 4311 (preview), 4312 (e2e), all
  with `--strictPort`. To stop a server left running, stop the `node` process
  listening on its port.
- `.gitattributes` keeps LF line endings, which Biome expects.
- On Windows, Git Bash rewrites arguments that start with `/` into paths
  (prefix the command with `MSYS_NO_PATHCONV=1`) and can drop backslashes in
  heredocs and `node -e`: edit source files with an editor, not through shell
  substitutions.
