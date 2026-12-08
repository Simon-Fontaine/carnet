# Git

`main` is always deployable: Vercel builds both sites from it on every push.

## One branch per change

Start from an up-to-date `main`, on a short-lived branch named after the kind
of change: `feat/…`, `fix/…`, `docs/…`, `refactor/…`, `chore/…`. It goes back
through a pull request merged with **Squash and merge**, so each change is
one commit on `main`. Delete the branch afterwards.

```sh
git switch main && git pull
git switch -c fix/contact-copy
# … small commits …
git push -u origin fix/contact-copy
gh pr create --fill            # then "Squash and merge" on GitHub
git switch main && git pull && git branch -D fix/contact-copy
```

Never commit straight to `main`.

## Commits

[Conventional Commits](https://www.conventionalcommits.org), in English:
`type(scope): what changed`, short and in the imperative.

| Type | For |
| --- | --- |
| `feat` | something new for the user |
| `fix` | a bug fix |
| `refactor` | code that changes, behaviour that doesn't |
| `style` | formatting only |
| `test` | the e2e checks and their tools |
| `docs` | documentation only |
| `chore` | tooling, dependencies, generated files, housekeeping |

The scope is optional: `carnet`, `core` (`@carnet/core`) or `portfolio`. For
example `feat(carnet): filter applications by channel`, or
`fix(portfolio): broken anchor in the mobile menu`.

Keep each commit focused and leave the code working after it:

```sh
npm run format && npm run lint && npm run typecheck
npm run build          # when either app changed
npm run test:e2e       # when Carnet changed
```

## Versions

Releases are tagged on `main` with [semantic versions](https://semver.org): a
change to the data format bumps the major version (`v2.0.0`), a feature the
minor version (`v1.1.0`), a fix the patch version (`v1.0.1`). Each release
gets a short entry at the top of [CHANGELOG.md](../CHANGELOG.md), and the root
`package.json` carries the same number.

```sh
git switch main && git pull
git tag -a v1.0.1 -m "v1.0.1" && git push origin v1.0.1
```

## Before every push

The repository is public. Nothing private goes in: no phone number, no e-mail
address other than the public one, no names of real contacts or employers
from a job search, no `carnet.json`, no letters, no `.env*` file. Examples use
neutral names (Acme, the demo's John Doe), and screenshots show the
demo only. Carnet keeps visitors' data in their own browser, and
`.gitignore` catches a stray backup, but read what is about to leave anyway:

```sh
git log origin/main..HEAD
git diff origin/main...HEAD
```
