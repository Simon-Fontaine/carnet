# Changelog

Newest first. Versions follow [semantic versioning](https://semver.org): a
change to the data format bumps the major version (v2.0.0), a feature the
minor version (v1.1.0), a fix the patch version (v1.0.1).

## v2.0.0 – 2026-12-08

### Carnet (`apps/carnet`)

- Data format 2: a photo is stored once, and the documents you send share
  their saved copies. Data, backups and sync folders from v1 upgrade on first
  open, and a copy of the v1 data is kept.
- Redesigned landing, welcome, Settings and application pages.
- Side panels you can resize and collapse, each remembering its width.
- Editing on phones, switching between a CV and its letter in the editor, the
  offer beside the document, and Ctrl/⌘ K to jump anywhere. Shortcut hints
  show ⌘ on a Mac.
- A phone field with country codes; a number left unfinished goes back to the
  saved one.
- The assistant keeps one history of its proposals, with Undo, and is told
  when you undo a change you accepted. Its privacy filter is stricter.
- Two open tabs no longer write over each other: each picks up the other's
  changes.
- Sturdier storage, sync and offline updates, and faster loading. The service
  worker opens files such as `/profile.schema.json` instead of the app.
- The rename dialog names the file it will create, and the letter's Date label
  is translated.

### Portfolio (`apps/portfolio`)

- Native CSS instead of Tailwind; the public CV prints exactly as before.

## v1.0.2 – 2026-12-06

### Carnet (`apps/carnet`)

- Updated the AI model catalog and pricing across all four providers:
  - **Google Gemini:** added Gemini 4 Hydrogen, Gemini 4 Neon and Gemini 4
    Carbon alongside Gemini 3.5 Flash-Lite and Gemini 3.8 Flash.
  - **Anthropic:** added Claude Fable 5.2 alongside Haiku 5.5, Sonnet 5.5 and
    Opus 5.5.
  - **OpenAI:** added GPT-6.2 Astra alongside GPT-6 Luna, GPT-6.1 Terra and
    GPT-6.2 Sol.
  - **OpenRouter:** added Mistral Large 4, Gemini 4 Hydrogen, GPT-6.2 Sol,
    Gemini 4 Neon and Claude Opus 5.5 (and updated Mistral Small to Mistral
    Small 4).

## v1.0.1 – 2026-12-06

### Carnet (`apps/carnet`)

- Accept Google Gemini's new `AQ.` API keys (alongside legacy `AIza` keys) in
  Settings and stop rejecting unfamiliar key prefixes before testing them with
  the provider.
- Support editing an entry's tool/technology list (`set_entry_tags`) and
  removing a bullet (`remove_highlight`) through `propose_profile_edits`, with
  per-operation schema guidance and field-path Zod validation errors.
- Guarantee the assistant never ends a turn with an empty reply when tool
  validation retries exhaust, a model returns empty content, or a request is
  refused, while preserving balanced tool replay for follow-up turns.
- Include the current user prompt when checking unknown terms on profile edits,
  and accept both `output_text` and `text` message parts from Responses API
  providers.

## v1.0.0 – 2026-12-06

First public release: **Carnet**
([carnet.simonfontaine.com](https://carnet.simonfontaine.com)) next to the
portfolio ([simonfontaine.com](https://www.simonfontaine.com)), in one npm
workspace (`apps/portfolio`, `apps/carnet`, `packages/core`).

### Carnet (`apps/carnet`)

A free job-search app that runs entirely in the browser: no account, no
server, offline once visited, in French and English, light and dark, on
computers and phones.

- A landing page with screenshots of the demo that follow the theme, and a
  first visit that starts from a guided profile, an imported CV, the demo
  (John Doe's fictional job search) or a backup, then a short guided tour of
  the navigation, played again from Settings.
- Today: what to do next, follow-ups due, documents in preparation and the
  month at a glance.
- A profile written once, in any language you need (French, English, Dutch,
  German built in, plus any BCP-47 tag), with each missing translation pointed
  out; a CV or letter takes the texts and labels of its language.
- Applications with their timeline, follow-up reminders and a "no reply"
  delay, and the other job-search activities.
- CVs and cover letters edited directly on the A4 page: as many pages as
  needed with clean breaks, a colour per document from saved favourites, an
  optional photo, the phone number shown or hidden per CV, and a print view
  that saves an exact PDF (`/print/<id>`). Sent documents are frozen.
- The job-search record, with an editable header for any employment service,
  printed or exported to Excel.
- One unified, optional AI assistant, straight from the browser: OpenRouter
  (sign-in with PKCE), or Anthropic, OpenAI or Google Gemini with the visitor's
  own key, or copy and paste with any AI, with an inline model switcher and
  automatic retry on rate limits. From every page and inside the editor (with a
  thread switcher between the open document and the job search), it reads job
  offers, checks details on demand, drafts follow-ups to copy and log in one
  click, and proposes document, application, event and profile changes in
  editable review cards—always without the visitor's name or contact details,
  plus a local e-mail/phone stripper when importing a CV.
- Data in IndexedDB with persistent storage, ZIP backups with a weekly
  reminder and an undoable restore, and an automatic backup to a folder in
  Chrome and Edge, with daily copies and conflict checks, all in one *Your
  data* card in Settings.
- English URLs, a strict CSP, and cookie-free audience measurement only with
  consent, with ids removed from every path.

### Portfolio (`apps/portfolio`)

- A French and English site with the public CV (`/fr/cv`, `/en/cv`) and its
  PDFs, checked at build time: no phone link, one page, up to date.
- Cookie-free Vercel Web Analytics and Speed Insights, only with consent.
- A Carnet section with French and English screenshots.

### Shared core (`packages/core`)

- The profile format, version 1: a zod schema and its generated JSON Schema.
- The "Classique" A4 CV and letter templates, design tokens, Papicons and a
  few glyphs of our own (one sun for both theme switches), and the consent
  logic both sites share.
