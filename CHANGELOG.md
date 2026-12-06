# Changelog

Newest first. Versions follow [semantic versioning](https://semver.org): a
feature bumps the minor version (v1.1.0), a fix the patch version (v1.0.1).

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
