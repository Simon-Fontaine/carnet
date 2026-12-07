/**
 * Profil: the source of every CV, written in one language or in French and
 * English side by side. Each change is saved at once; a change that would
 * make the profile invalid is refused (the fields check what is typed, so
 * this hardly happens).
 */
import { move } from "@carnet/core/cv";
import { type Profile, profileLanguages } from "@carnet/core/profile";
import { type Lang, tr } from "@carnet/core/text";
import { lazy, Suspense, useEffect, useState } from "react";
import { Icon } from "~/components/icons";
import { displayLang } from "~/components/lang-select";
import {
  attempt,
  MenuItem,
  Popover,
  toast,
  undoToast,
} from "~/components/overlays";
import { RestoreButton } from "~/components/restore";
import { Page } from "~/components/shell";
import { SortableList } from "~/components/sortable";
import { Button, Card, PageHeader, Select } from "~/components/ui";
import { t, tPlural, uiLang, useUiLang } from "~/i18n";
import { createCv, editProfile, saveProfile } from "~/lib/actions";
import { scrollBehavior } from "~/lib/media";
import { readPref, writePref } from "~/lib/prefs";
import { getStore, shallowEqual, useStoreSelector } from "~/lib/store";
import { navigate } from "~/router";
import {
  PlainField,
  TextField,
  UrlField,
  type Writing,
  WritingContext,
} from "./fields";
import { PhotoField } from "./photo";
import { AddLanguageMenu, ExportMenu, LinksField } from "./profile-controls";
import {
  AddSection,
  assign,
  placeOf,
  SectionBlock,
  type SectionState,
  shownIn,
  type Update,
  untranslated,
} from "./sections";

const ImportCv = lazy(() =>
  import("~/ai/import-cv").then((m) => ({ default: m.ImportCv })),
);

let warnedAt = 0;
const update: Update = (change) => {
  const res = editProfile(change);
  if (!res.ok && Date.now() - warnedAt > 4000) {
    warnedAt = Date.now();
    toast(`${t("profile.notSaved")} ${res.issue}`, {
      tone: "error",
    });
  }
};

const WRITING_KEY = "carnet-profile-writing";

function useWriting(profile: Profile) {
  const languages = profileLanguages(profile, uiLang());
  const [shown, setShown] = useState<[Lang] | [Lang, Lang]>(() => {
    const saved = readPref(WRITING_KEY);
    if (saved) {
      const parts = saved.split(",").filter((l) => languages.includes(l));
      if (parts.length === 2 && parts[0] !== parts[1])
        return [parts[0], parts[1]];
      if (parts.length === 1) return [parts[0]];
    }
    return languages.length === 2
      ? [languages[0], languages[1]]
      : [languages[0]];
  });

  // Keep visible languages valid if the profile's language list changes.
  const valid: [Lang] | [Lang, Lang] = (() => {
    const kept = shown.filter((l) => languages.includes(l));
    if (kept.length === 2 && kept[0] !== kept[1]) return [kept[0], kept[1]];
    if (kept.length === 1) return [kept[0]];
    return [languages[0]];
  })();

  const choose = (next: [Lang] | [Lang, Lang]) => {
    setShown(next);
    writePref(WRITING_KEY, next.join(","));
  };

  const writing: Writing = { languages, shown: valid };
  return { writing, choose };
}

function jump(id: string) {
  const target = document.getElementById(id);
  target?.scrollIntoView({ behavior: scrollBehavior(), block: "start" });
  if (target?.tabIndex === -1) target.focus({ preventScroll: true });
}

export default function ProfilePage() {
  const ui = useUiLang();
  const { profile, photoSha, hasCv } = useStoreSelector(
    (s) => ({
      profile: s.profile,
      photoSha: s.photoSha,
      hasCv: s.documents.some((d) => d.kind === "cv"),
    }),
    shallowEqual,
  );
  const { writing, choose: setShown } = useWriting(profile);
  const [open, setOpen] = useState<Set<string>>(() => new Set());
  const [fresh, setFresh] = useState<string | null>(null);
  const [renaming, setRenaming] = useState<string | null>(null);

  const toggleOpen = (key: string) =>
    setOpen((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  const openItem = (key: string) =>
    setOpen((prev) => {
      if (prev.has(key)) return prev;
      const next = new Set(prev);
      next.add(key);
      return next;
    });

  const addLanguage = (code: Lang) => {
    const next = [...new Set([...writing.languages, code])];
    update((p) => {
      p.languages = next;
    });
    setShown([writing.shown[0], code]);
  };

  const removeLanguage = (code: Lang) => {
    if (writing.languages.length <= 1) return;
    const before = [...writing.languages];
    const next = before.filter((l) => l !== code);
    update((p) => {
      p.languages = next;
    });
    const remaining = writing.shown.filter((l) => l !== code);
    setShown(
      remaining.length === 2
        ? [remaining[0], remaining[1]]
        : [remaining[0] ?? next[0]],
    );
    undoToast(
      t("profile.removedFromProfileLanguages", { code: displayLang(code, ui) }),
      () =>
        update((p) => {
          p.languages = before;
        }),
    );
  };
  // Something to export beyond a name: an entry, a skill group or a text.
  const hasContent = profile.sections.some((s) =>
    s.kind === "entries"
      ? s.entries.length > 0
      : s.kind === "skills"
        ? s.groups.length > 0
        : tr(s.text, writing.shown[0], writing.languages).trim() !== "",
  );
  const shown = shownIn(writing);
  const state: SectionState = {
    update,
    open,
    toggleOpen,
    openItem,
    fresh,
    setFresh,
  };
  const contact = profile.contact;
  // ?import=1: back from OpenRouter's sign-in during an import (open once, clear query).
  const [importing, setImporting] = useState(
    () => new URLSearchParams(location.search).get("import") === "1",
  );
  useEffect(() => {
    if (new URLSearchParams(location.search).get("import") === "1") {
      navigate("/profile", { replace: true });
    }
  }, []);

  const imported = (next: Profile) => {
    const before = getStore().profile;
    saveProfile(next);
    setImporting(false);
    undoToast(t("profile.profileReplacedByYourCvs"), () => saveProfile(before));
  };

  // Multi-language: what is left to translate across ALL profile languages.
  const missing =
    writing.languages.length > 1
      ? untranslated(profile, writing.languages)
      : null;
  const [visited, setVisited] = useState(0);
  const nextMissing = () => {
    const places = missing?.places ?? [];
    const place = places.find((p) => p.order > visited) ?? places[0];
    if (!place) return;
    setVisited(place.order);
    // Ensure a language that needs translation at this spot is visible on screen.
    const visibleMissing = place.missingLangs.some((l) =>
      writing.shown.includes(l),
    );
    if (!visibleMissing && place.missingLangs[0]) {
      const targetLang = place.missingLangs[0];
      const baseLang = writing.shown[0];
      setShown(
        baseLang && baseLang !== targetLang
          ? [baseLang, targetLang]
          : [targetLang],
      );
    }
    if (place.rename) setRenaming(place.rename);
    if (place.open) {
      setFresh(null);
      openItem(place.open);
    }
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        const root = document.querySelector<HTMLElement>(place.selector);
        const field = root?.querySelector<HTMLElement>("[data-missing]");
        (field ?? root)?.scrollIntoView({
          behavior: scrollBehavior(),
          block: "center",
        });
        field?.focus({ preventScroll: true });
      }),
    );
  };

  const parts: [string, string][] = [
    ["identity", t("profile.identity")],
    ["contact", t("profile.contactDetails")],
    ...profile.sections.map((s): [string, string] => [
      `s-${s.id}`,
      shown(s.title) || t("common.untitled"),
    ]),
  ];

  return (
    <Page>
      <WritingContext value={writing}>
        <PageHeader
          title={t("nav.profile")}
          description={t("profile.theBasisOfAllYour")}
          actions={
            <>
              {!hasCv && (
                <Button
                  variant="primary"
                  icon="documents"
                  onClick={() =>
                    attempt(() =>
                      navigate(
                        `/editor/${createCv({
                          lang:
                            writing.shown.length === 1
                              ? writing.shown[0]
                              : uiLang(),
                          title: t("profile.mainCv"),
                        })}`,
                      ),
                    )
                  }
                >
                  {t("profile.createACv")}
                </Button>
              )}
              <RestoreButton
                profileOnly
                after="/profile"
                trigger={(chooseFile, reading) => (
                  <Popover
                    align="end"
                    button={(props) => (
                      <Button icon="upload" busy={reading} {...props}>
                        {t("common.import")}
                      </Button>
                    )}
                  >
                    {(close) => (
                      <>
                        <MenuItem
                          icon="sparkles"
                          hint={t("profile.pasteItsTextAnAi")}
                          onSelect={() => {
                            close();
                            setImporting(true);
                          }}
                        >
                          {t("profile.fromAnExistingCv")}
                        </MenuItem>
                        <MenuItem
                          icon="upload"
                          hint={t("profile.aJsonFileExportedFrom")}
                          onSelect={() => {
                            close();
                            chooseFile();
                          }}
                        >
                          {t("profile.fromAProfileFile")}
                        </MenuItem>
                      </>
                    )}
                  </Popover>
                )}
              />
              {hasContent && (
                <ExportMenu profile={profile} photoSha={photoSha} />
              )}
            </>
          }
        />

        <div className="mb-4 lg:hidden">
          <Select
            aria-label={t("profile.jumpToASection")}
            value=""
            onChange={(e) => {
              if (e.target.value) jump(e.target.value);
            }}
          >
            <option value="">{t("profile.jumpToASection2")}</option>
            {parts.map(([id, label]) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </Select>
        </div>

        <div className="grid grid-cols-1 gap-10 lg:grid-cols-[12rem_minmax(0,1fr)]">
          <nav
            aria-label={t("profile.profileParts")}
            className="hidden lg:block"
          >
            <div className="sticky top-6 flex flex-col gap-0.5">
              {parts.map(([id, label]) => (
                <a
                  key={id}
                  href={`#${id}`}
                  onClick={(e) => {
                    e.preventDefault();
                    jump(id);
                  }}
                  className="rounded-md px-2.5 py-1.5 text-ink-2 transition-colors hover:bg-hover hover:text-ink"
                >
                  {label}
                </a>
              ))}
            </div>
          </nav>

          <div className="flex min-w-0 flex-col gap-10">
            <div className="flex flex-col gap-2 rounded-lg border border-line bg-surface px-4 py-3 shadow-sm">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className="mr-1 text-sm font-medium text-ink-2"
                  aria-hidden="true"
                >
                  {writing.languages.length > 1
                    ? t("profile.profileLanguages")
                    : t("profile.profileLanguage")}
                </span>
                <fieldset
                  aria-label={t("profile.profileLanguages")}
                  className="flex flex-wrap items-center gap-1.5"
                >
                  {writing.languages.map((code) => {
                    const active =
                      writing.shown.length === 1 && writing.shown[0] === code;
                    return (
                      <span
                        key={code}
                        className="inline-flex items-center overflow-hidden rounded-md border border-line bg-bg"
                      >
                        <button
                          type="button"
                          aria-pressed={active}
                          onClick={() => setShown([code])}
                          className={
                            active
                              ? "h-7 bg-accent-soft px-2.5 text-sm font-medium text-accent"
                              : "h-7 px-2.5 text-sm text-ink-2 hover:bg-hover hover:text-ink"
                          }
                        >
                          {displayLang(code, ui)}
                        </button>
                        {writing.languages.length > 1 && (
                          <button
                            type="button"
                            aria-label={t("profile.remove", {
                              code: displayLang(code, ui),
                            })}
                            onClick={() => removeLanguage(code)}
                            className="flex h-7 w-6 items-center justify-center text-ink-3 hover:bg-hover hover:text-ink"
                          >
                            <Icon name="x" size="xs" />
                          </button>
                        )}
                      </span>
                    );
                  })}
                  {writing.languages.length === 2 && (
                    <Button
                      size="sm"
                      variant={
                        writing.shown.length === 2 ? "secondary" : "ghost"
                      }
                      aria-pressed={writing.shown.length === 2}
                      className={
                        writing.shown.length === 2
                          ? "border-accent bg-accent-soft text-accent"
                          : undefined
                      }
                      onClick={() =>
                        setShown([writing.languages[0], writing.languages[1]])
                      }
                    >
                      {t("profile.sideBySide")}
                    </Button>
                  )}
                  {writing.languages.length > 2 && (
                    <Select
                      size="sm"
                      aria-label={t("profile.compareSideBySideWith")}
                      value={writing.shown[1] ?? ""}
                      onChange={(e) => {
                        const target = e.target.value;
                        setShown(
                          target
                            ? [writing.shown[0], target]
                            : [writing.shown[0]],
                        );
                      }}
                      className="w-auto"
                    >
                      <option value="">{t("profile.compareWith")}</option>
                      {writing.languages
                        .filter((l) => l !== writing.shown[0])
                        .map((code) => (
                          <option key={code} value={code}>
                            {displayLang(code, ui)}
                          </option>
                        ))}
                    </Select>
                  )}
                  <AddLanguageMenu
                    existing={writing.languages}
                    onAdd={addLanguage}
                  />
                </fieldset>
              </div>
              <p className="text-sm text-ink-3">
                {writing.languages.length > 1
                  ? t("profile.eachCvTakesTextsIn")
                  : t("profile.aCvInAnotherLanguage")}
              </p>
              {missing &&
                (missing.count ? (
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span className="flex items-center gap-1.5 text-sm font-medium text-amber">
                      <span
                        aria-hidden="true"
                        className="size-2 rounded-full bg-amber"
                      />
                      {tPlural("profile.untranslatedCount", missing.count)}
                    </span>
                    <Button
                      size="sm"
                      variant="ghost"
                      icon="arrowRight"
                      onClick={nextMissing}
                    >
                      {t("profile.goToTheNextOne")}
                    </Button>
                  </div>
                ) : (
                  <p className="flex items-center gap-1.5 text-sm font-medium text-green">
                    <Icon name="check" size="sm" />
                    {t("profile.everythingIsTranslated")}
                  </p>
                ))}
            </div>

            <Card
              id="identity"
              title={t("profile.identity")}
              description={t("profile.atTheTopOfEvery")}
            >
              <div className="flex flex-col gap-4">
                <PhotoField photoSha={photoSha} />
                <PlainField
                  label={t("profile.fullName")}
                  maxLength={100}
                  autoComplete="name"
                  value={profile.name}
                  onChange={(name) =>
                    update((p) => {
                      p.name = name;
                    })
                  }
                />
                <TextField
                  label={t("profile.headline")}
                  hint={t("profile.underYourNameEG")}
                  maxLength={200}
                  value={profile.headline}
                  onChange={(headline) =>
                    update((p) => {
                      p.headline = headline ?? "";
                    })
                  }
                />
                <TextField
                  label={t("profile.summary")}
                  hint={t("profile.aFewLinesEachCv")}
                  multiline
                  value={profile.summary}
                  onChange={(summary) =>
                    update((p) => assign(p, "summary", summary))
                  }
                />
              </div>
            </Card>

            <Card
              id="contact"
              title={t("profile.contactDetails")}
              description={t("profile.underYourNameOnYour")}
            >
              <div className="flex flex-col gap-4">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <PlainField
                    label={t("common.email")}
                    type="email"
                    autoComplete="email"
                    maxLength={200}
                    value={contact.email}
                    onChange={(email) =>
                      update((p) =>
                        assign(p.contact, "email", email || undefined),
                      )
                    }
                  />
                  <PlainField
                    label={t("common.phone")}
                    hint={t("profile.eachCvShowsItOr")}
                    type="tel"
                    autoComplete="tel"
                    maxLength={40}
                    value={contact.phone}
                    onChange={(phone) =>
                      update((p) =>
                        assign(p.contact, "phone", phone || undefined),
                      )
                    }
                  />
                </div>
                <div className="flex flex-col gap-4">
                  <TextField
                    label={t("common.city")}
                    maxLength={80}
                    value={contact.location?.city}
                    onChange={(city) =>
                      update((p) =>
                        assign(
                          p.contact,
                          "location",
                          placeOf(city, p.contact.location?.country),
                        ),
                      )
                    }
                  />
                  <TextField
                    label={t("profile.country")}
                    maxLength={80}
                    value={contact.location?.country}
                    onChange={(country) =>
                      update((p) =>
                        assign(
                          p.contact,
                          "location",
                          placeOf(p.contact.location?.city, country),
                        ),
                      )
                    }
                  />
                </div>
                <UrlField
                  label={t("profile.website")}
                  value={contact.website}
                  onChange={(website) =>
                    update((p) => assign(p.contact, "website", website))
                  }
                />
                <LinksField links={contact.links ?? []} update={update} />
              </div>
            </Card>

            <SortableList
              items={profile.sections}
              getId={(s) => s.id}
              onMove={(from, to) =>
                update((p) => {
                  p.sections = move(p.sections, from, to);
                })
              }
            >
              {(section, handle) => (
                <SectionBlock
                  section={section}
                  index={profile.sections.indexOf(section)}
                  count={profile.sections.length}
                  handle={handle}
                  state={state}
                  renaming={renaming === section.id}
                  setRenaming={(on) => setRenaming(on ? section.id : null)}
                />
              )}
            </SortableList>

            <div className="flex flex-wrap items-center gap-3 border-t border-line pt-6">
              <AddSection
                profile={profile}
                update={update}
                onAdded={(id, rename) => {
                  if (rename) setRenaming(id);
                  setTimeout(() => jump(`s-${id}`), 50);
                }}
              />
              <p className="text-sm text-ink-3">
                {t("profile.aNewSectionStaysHidden")}
              </p>
            </div>
          </div>
        </div>
      </WritingContext>
      {importing && (
        <Suspense fallback={null}>
          <ImportCv
            open={importing}
            onClose={() => setImporting(false)}
            onImport={imported}
            returnTo="/profile?import=1"
          />
        </Suspense>
      )}
    </Page>
  );
}
