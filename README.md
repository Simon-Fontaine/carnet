# simonfontaine.com and Carnet

One npm workspace: two apps and the package they share.

| Folder | What it is | Built with |
| --- | --- | --- |
| [`apps/portfolio`](apps/portfolio) | [simonfontaine.com](https://www.simonfontaine.com): Simon's portfolio and public CV, in French and English | Next.js 16, static |
| [`apps/carnet`](apps/carnet) | [carnet.simonfontaine.com](https://carnet.simonfontaine.com): a free job-search app that keeps everything in the browser | Vite 8, offline PWA |
| [`packages/core`](packages/core) | `@carnet/core`: the profile format, the CV and letter templates, design tokens and icons | TypeScript, zod |

Both apps use React 19 and native layered CSS Modules.

## Carnet

- Applications with their timeline, follow-up reminders and a "no reply"
  delay, and the other job-search activities.
- A CV and a cover letter for each offer (in French, English, Dutch, German
  or any BCP-47 language), edited directly on the A4 page, over as many pages
  as needed, and saved as PDF by the browser. Sent documents are frozen.
- The job-search record to hand in, printed or as an Excel file.
- An optional, unified AI assistant across every page and inside the editor:
  it reads your Carnet data on demand, tailors CVs and letters (every change
  reviewed on the page), proposes application/event/activity/profile updates
  in Review Cards with Undo, reads job offers, and drafts follow-ups. Connects
  directly from the browser to OpenRouter, Anthropic, OpenAI or Google Gemini,
  or works via copy and paste with any AI.
- No account and no server: the data stays in the browser, backed up as a
  ZIP file or, in Chrome and Edge, automatically to a folder.
- A short guided tour on the first visit, played again from Settings.
- French and English, light and dark, on computers and phones, offline once
  visited.

| Path | Page |
| --- | --- |
| `/` | The landing page, or Today once started |
| `/about` | The landing page, always |
| `/welcome` | First visit: how to start |
| `/applications`, `/applications/:id` | Applications, and one application |
| `/activities` | Other job-search activities |
| `/documents` | Every CV and letter |
| `/editor/:id` | The CV or letter editor |
| `/profile` | The profile all documents draw from |
| `/report` | The job-search record |
| `/settings` | Data and backups, assistant, colours, delays, interface |
| `/print/:id`, `/print/report` | Print views |
| `/privacy` | Privacy |
| `/connect/openrouter` | OpenRouter's sign-in callback |

## Run locally

Requires Node.js 22.

```sh
npm install
npm run dev            # portfolio, http://localhost:3000
npm run dev:carnet     # Carnet, http://localhost:4310
```

Carnet's production build, with the CSP from `vercel.json` and the service
worker:

```sh
npm run build -w carnet
npm run preview -w carnet   # http://localhost:4311
```

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev`, `npm run dev:carnet` | Development servers |
| `npm run build` | Builds both apps (the portfolio's build runs `check-cv` first) |
| `npm run lint` | Biome: lint and formatting check |
| `npm run format` | Biome: formats and applies safe fixes |
| `npm run typecheck` | TypeScript in every workspace, Carnet's e2e checks included |
| `npm run test:e2e` | Carnet end to end, in Google Chrome |
| `npm run schema` | Regenerates `packages/core/profile.schema.json` |
| `npm run preview -w carnet` | Serves Carnet's build on port 4311 |
| `npm run screens -w carnet` | Remakes Carnet's screenshots, `og.png` and the portfolio's Carnet images |
| `npm run check-cv -w portfolio` | Checks the public CV PDFs |

## Where Carnet keeps data

Nothing leaves the visitor's browser:

- **IndexedDB (`carnet`):** the data, as one document (`data`), attached files
  stored by SHA-256 (`files`), the assistant's conversations (`chats`: one
  per document, one beside every page), saved AI keys (`secrets`), and
  backup state (`meta`).
- **`localStorage`:** preferences only (language, theme, analytics choice,
  the tour seen). **`sessionStorage`:** AI keys kept for this tab only.

AI keys and conversations are never part of a backup, manual or automatic.

### Backups

Both kinds live in *Settings → Your data*:

- **Download a backup** (every browser): one ZIP file with `carnet.json` and
  every file in readable folders, useful even without Carnet. Carnet reminds
  the visitor when the last backup is more than a week old. **Restore a
  backup** checks the file before replacing anything, and can be undone for a
  few seconds.
- **Automatic backup to a folder** (Chrome and Edge): after every change,
  Carnet writes `carnet.json` and `fichiers/` to a folder of the visitor's
  choice (OneDrive or Dropbox work), plus one copy of the data per day in
  `copies/` (30 kept). It never overwrites a folder changed elsewhere: the
  visitor chooses which version to keep.

## Updating the portfolio from Carnet

1. In Carnet, *Profile → Export → For a website* downloads `profile.json`
   without the phone number. Save it as `apps/portfolio/src/content/profile.json`.
2. Print `/fr/cv` and `/en/cv` from Chrome or Edge (*Save as PDF*, default
   margins, scale 100 %) to `apps/portfolio/public/cv/Simon_Fontaine_CV_FR.pdf`
   and `Simon_Fontaine_CV_EN.pdf`.
3. `npm run build -w portfolio` checks them: it fails if a PDF contains a
   `tel:` link, and warns if a PDF is not one page or is older than
   `profile.json` or `site.json`. The build also stops on a `profile.json`
   that doesn't match the format, has a phone number, or lacks the e-mail
   address or the website.

## Screenshots

`npm run screens -w carnet` builds Carnet, opens the demo (fictional data,
AI mocked) and writes:

- `apps/carnet/public/screens/<page>-<lang>-<theme>.webp`: the landing
  page's pictures (Today on a computer and a phone, the editor, the record),
  in French and English, light and dark. The landing shows the ones matching
  the current theme, and the service worker keeps only those a visitor has
  seen.
- `apps/carnet/public/og.png`: the link preview.
- `apps/portfolio/public/images/projects/carnet-{today,editor}-{fr,en}.webp`.

Run it last, once the interface is final.

## Deployment

Two Vercel projects on this repository, so that Carnet has its own origin:

| Project | Root Directory | Domain |
| --- | --- | --- |
| Portfolio | `apps/portfolio` | `simonfontaine.com`, `www.simonfontaine.com` |
| Carnet | `apps/carnet` | `carnet.simonfontaine.com` |

Each app's `vercel.json` installs the whole workspace from the repository root
(`npm ci` there): installed from the app's folder, npm would leave out the
root's TypeScript and types, which the portfolio's build needs. Each app's
`package.json` asks for Node.js 22. `apps/carnet/vercel.json` also sets the
CSP, the security headers, caching and the single-page rewrite.

## Audience measurement

Both sites can use Vercel Web Analytics (and Speed Insights on the
portfolio), without cookies, and load them only after the visitor accepts in
the consent card. Global Privacy Control counts as a refusal. Carnet sends
page paths only: ids become placeholders (`/applications/[id]`,
`/editor/[id]`, `/print/[id]`), unknown paths become `/[not-found]`, and the
query string and hash are dropped.

## Checks

```sh
npm run format && npm run lint && npm run typecheck
npm run build
npm run test:e2e
```

`npm run test:e2e` builds Carnet, serves it with its production CSP on port
4312 and drives the installed Google Chrome with Playwright
(`apps/carnet/e2e`): onboarding, the guided tour and the demo, the editor's
assistant with each provider and the one beside every page, multi-page CVs
and letters down to the PDF, floating panels, fields, phones and offline
use. The AI providers are mocked and any other
request leaving the machine fails the test, so it needs no key and costs
nothing. Screenshots and PDFs land in `apps/carnet/e2e/results/`, ignored by
git.

## Documentation

- [AGENTS.md](AGENTS.md): how to work on this code: principles, conventions,
  design and copy rules.
- [docs/APP.md](docs/APP.md): Carnet's decisions, and what was rejected.
- [docs/GIT.md](docs/GIT.md): branches, commits and releases.
- [packages/core/README.md](packages/core/README.md): the profile format and
  the templates.
- [CHANGELOG.md](CHANGELOG.md): releases.

## License

Copyright (C) 2026 Simon Fontaine.

Licensed under the **GNU Affero General Public License v3.0** (AGPL-3.0-only,
see [LICENSE](LICENSE)). A modified or hosted version must stay open source
under the same license and keep the copyright and attribution notices.

Third-party assets:

- Fonts: [Bricolage Grotesque](https://github.com/ateliertriay/bricolage),
  [Figtree](https://github.com/erikdkennedy/figtree) and
  [Source Sans 3](https://github.com/adobe-fonts/source-sans) (SIL Open Font
  License).
- Icons: [Papicons](https://github.com/PapillonApp/papicons) by Association
  Papillon (MIT), in both apps (`packages/core/src/papicons.ts`), beside a
  few drawn here (`packages/core/src/glyphs.ts`, Carnet's `icons.tsx`); the
  GitHub and LinkedIn logos from [Simple Icons](https://simpleicons.org)
  (CC0).
