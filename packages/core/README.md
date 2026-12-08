# @carnet/core

What Carnet and the portfolio share: the profile format (the contract), the
CV and letter templates, design tokens and icons. TypeScript source, compiled
by each app: no build step, no npm release.

| Import | What it holds |
| --- | --- |
| `@carnet/core/profile` | The profile format: types, `parseProfile`, `publicProfile` and helpers (the zod schema itself is in `/schema`) |
| `@carnet/core/cv`, `/letter` | A document's selection and wording, resolved into exactly what the page shows; `TEMPLATE` |
| `@carnet/core/paper`, `/paper.css` | The "Classique" A4 template: `CvPaper`, `LetterPaper` |
| `@carnet/core/text`, `/format`, `/labels`, `/names` | Multilingual texts (`Record<Lang, string>`), French spacing, `Intl` dates/places/links, document labels (FR, EN, NL, DE), file names |
| `@carnet/core/reset.css`, `/tokens.css`, `/base.css`, `/icon.css` | Shared CSS foundation (`@layer reset, tokens, base, core`) |
| `@carnet/core/icon`, `/papicons`, `/cn` | Papicons and zero-dependency class joining |
| `@carnet/core/consent` | The visitor's choice about analytics: storage, Global Privacy Control, the consent card's behaviour |
| `@carnet/core/profile.schema.json` | The format as a JSON Schema, generated from the code |

## The profile format, version 1

A profile is one JSON file. Carnet exports it (*Profile → Export*); the
portfolio reads it from `apps/portfolio/src/content/profile.json`.

```json
{
  "$schema": "https://carnet.simonfontaine.com/profile.schema.json",
  "format": "carnet-profile",
  "version": 1,
  "updated": "2026-12-03T09:00:00Z",
  "name": "Camille Exemple",
  "headline": { "fr": "Développeuse web", "en": "Web Developer" },
  "contact": {
    "email": "camille@example.com",
    "location": { "city": "Namur", "country": { "fr": "Belgique", "en": "Belgium" } },
    "links": [{ "label": "GitHub", "url": "https://github.com/example" }]
  },
  "sections": [
    {
      "id": "experience",
      "kind": "entries",
      "title": { "fr": "Expérience professionnelle", "en": "Work Experience" },
      "entries": [
        {
          "id": "atelier",
          "title": { "fr": "Développeuse front-end", "en": "Front-end Developer" },
          "subtitle": "L'Atelier Numérique",
          "period": { "start": "2024-09", "end": "present" },
          "location": { "city": "Namur" },
          "tags": ["TypeScript", "React"],
          "highlights": [
            { "id": "h1", "text": { "fr": "Refonte du site de réservation.", "en": "Rebuilt the booking site." } }
          ]
        }
      ]
    },
    {
      "id": "skills",
      "kind": "skills",
      "title": { "fr": "Compétences et langues", "en": "Skills and Languages" },
      "groups": [
        { "id": "web", "name": "Web", "items": ["TypeScript", "React", "CSS"] },
        {
          "id": "languages",
          "name": { "fr": "Langues", "en": "Languages" },
          "items": [{ "fr": "Français – langue maternelle", "en": "French – native" }]
        }
      ]
    }
  ]
}
```

**Texts.** A text is either the same in every language (`"Java"`) or a map
keyed by BCP-47 language code (`{ "fr": "Projets", "en": "Projects", "nl": "Projecten" }`).
A profile may list its active `languages` (e.g. `["fr", "en", "nl"]`). Built-in
document templates (`docLabels`) ship for French, English, Dutch and German,
and any other BCP-47 language code formats dates with `Intl`. When a language
is missing on a field, `tr()` falls back to the profile's preferred languages
so a single-language profile still renders cleanly in another language.

**Sections.** The profile is a list of sections in their default order (each
CV picks its own). Three kinds:

- `entries`: experience, education, projects, volunteering… Each entry has a
  `title` (job, degree, project) and optionally a `subtitle` (organisation,
  in italics), a `note` (after the title), a `url` (linked from the subtitle,
  or from the title when there is no subtitle), a `repository`, a `period`, a
  `location`, a `summary`, `tags` (tools, technologies) and `highlights` (the
  bullet points).
- `skills`: named groups of items. A group with the id `languages` holds the
  languages, as "Language – level".
- `text`: one free paragraph.

**Ids.** Sections, entries, groups and highlights have ids
(`[A-Za-z0-9][A-Za-z0-9_-]{0,63}`), unique among their siblings and stable:
documents point to entries and bullets by id, so rewording the profile never
breaks a CV.

**Values.** Dates are `"2026"` or `"2026-02"`; a period without `end` is a
single date, and `"end": "present"` an ongoing one. Links are `https://` or
`http://` only. The optional `photo` is a small JPEG, PNG or WebP as a
`data:` URL.

**Private.** `contact.phone` is private: `publicProfile()` leaves it out,
Carnet's *Export → For a website* goes through it, and the portfolio's build
refuses a profile that has a phone number.

**Strict.** Unknown fields are refused rather than dropped, so a typo fails
loudly instead of losing data.

## Versions

`format` and `version` identify a file. A breaking change to the format gets
a new version, and later versions will upgrade older files on import. A file
from a newer version is refused with a clear reason (`newerVersion`) rather
than read approximately.

- **Version 1** (December 2026): the first public format.

`profile.schema.json` is generated from the zod schema in `src/schema.ts`:
run `npm run schema` after changing the format. Carnet serves it at its `$id`,
so editors can validate a profile through `$schema`.

## Documents

A CV is a selection over the profile (`CvLayout`): sections switched on and
ordered, entries and bullets picked and ordered, lines hidden per entry, and
texts reworded for this CV only (`text`, keyed by field; see `src/cv.ts`).
`resolveCv(layout, profile, lang)` returns exactly what the page shows. The
portfolio's public CV is such a layout, in `apps/portfolio/src/content/site.json`.

A letter (`LetterContent`) has its own text and takes its header from the
profile; `resolveLetter` does the same job for it.

## The template

`CvPaper` and `LetterPaper` draw an A4 sheet (210 × 297 mm, class `paper`)
with the document's margins inside it. To print, show the sheet alone on a
page without margins (`@page { size: A4; margin: 0 }`): the browser then has
no room for its headers and footers. Sizes are in points, as in print.

By default a document is one page (the portfolio's CV). With `paged`, the
content runs over as many pages as it needs: the blocks a page may start with
carry `data-unit` (`"keep"` stays with the next one), and Carnet places the
breaks and draws the sheets.

The text is Source Sans 3 (400, italic 400 and 700, loaded by each app), with
no ligatures and no hyphenation, so applicant tracking systems read it as
written. Links are real links in the PDF.

Per document: an accent colour (`--doc-accent`, for the name and the section
headings) and an optional photo. `TEMPLATE` (in `src/cv.ts`) names the
template and its version. Sent documents keep the version they were printed
with, so a change that moves text on the page gets a new version, and the old
one stays.

## Design tokens and CSS layers

`@carnet/core` provides the shared CSS foundation across four cascade layers
(`reset`, `tokens`, `base`, `core`), leaving `primitives` and `features` for
each app's CSS Modules:

- `reset.css`: minimal modern reset inside `@layer reset` (plus unlayered `[hidden]`).
- `tokens.css`: the warm paper/ink/accent OKLCH palette in light and `.dark`,
  elevation shadows, focus rings and `--ease-out`.
- `base.css`: document defaults, `.sr-only`, focus outlines and unlayered
  `prefers-reduced-motion`.
- `icon.css` and `paper.css`: icon sizing and fixed light-mode document styling
  for `CvPaper` / `LetterPaper`.

An app declares the shared layer order and imports them from its root stylesheet:

```css
@layer reset, tokens, base, core, primitives, features;

@import "@carnet/core/reset.css";
@import "@carnet/core/tokens.css";
@import "@carnet/core/base.css";
@import "@carnet/core/icon.css";
@import "@carnet/core/paper.css";
```
