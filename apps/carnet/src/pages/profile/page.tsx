/**
 * Profil: the source of every CV, written in one language or in French and
 * English side by side. Each change is saved at once; a change that would
 * make the profile invalid is refused (the fields check what is typed, so
 * this hardly happens).
 */
import { ascii } from "@carnet/core/names";
import {
  type Link,
  type Profile,
  parseProfile,
  profileLanguages,
  publicProfile,
} from "@carnet/core/profile";
import { docLangs, isLang, type Lang, tr } from "@carnet/core/text";
import { lazy, Suspense, useEffect, useState } from "react";
import { Icon } from "~/components/icons";
import { displayLang } from "~/components/lang-select";
import {
  attempt,
  MenuItem,
  MenuSeparator,
  Popover,
  toast,
  undoToast,
} from "~/components/overlays";
import { RestoreButton } from "~/components/restore";
import { Page } from "~/components/shell";
import {
  Button,
  Card,
  IconButton,
  Input,
  PageHeader,
  Select,
} from "~/components/ui";
import { t, uiLang, useUiLang } from "~/i18n";
import { createCv, editProfile, saveProfile } from "~/lib/actions";
import { downloadBlob } from "~/lib/files";
import { readPref, writePref } from "~/lib/prefs";
import { getStore, useStore } from "~/lib/store";
import { navigate } from "~/router";
import {
  FieldLabel,
  normalizeUrl,
  PlainField,
  TextField,
  UrlField,
  type Writing,
  WritingContext,
} from "./fields";
import { PhotoField } from "./photo";

const ImportCv = lazy(() =>
  import("~/ai/import-cv").then((m) => ({ default: m.ImportCv })),
);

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

let warnedAt = 0;
const update: Update = (change) => {
  const res = editProfile(change);
  if (!res.ok && Date.now() - warnedAt > 4000) {
    warnedAt = Date.now();
    toast(`${t("Pas enregistré :", "Not saved:")} ${res.issue}`, {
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

/** Add a new language to the profile (built-in FR/EN/NL/DE or any BCP-47 code). */
function AddLanguageMenu({
  existing,
  onAdd,
}: {
  existing: readonly Lang[];
  onAdd: (lang: Lang) => void;
}) {
  const ui = useUiLang();
  const [custom, setCustom] = useState("");
  const [customOpen, setCustomOpen] = useState(false);
  const candidates = docLangs.filter((l) => !existing.includes(l));
  const normalized = custom.trim().toLowerCase().replace(/_/, "-");
  const formatted = normalized.includes("-")
    ? `${normalized.split("-")[0]}-${normalized.split("-")[1].toUpperCase()}`
    : normalized;
  const customValid = isLang(formatted) && !existing.includes(formatted);

  return (
    <Popover
      align="start"
      button={(props) => (
        <Button size="sm" variant="ghost" icon="plus" {...props}>
          {t("Ajouter une langue", "Add a language")}
        </Button>
      )}
    >
      {(close) => (
        <div className="min-w-44">
          {candidates.map((code) => (
            <MenuItem
              key={code}
              onSelect={() => {
                close();
                setCustomOpen(false);
                onAdd(code);
              }}
            >
              <span className="flex items-center gap-2">
                <span className="w-7 text-xs font-semibold text-ink-3 uppercase">
                  {code}
                </span>
                <span>{displayLang(code, ui)}</span>
              </span>
            </MenuItem>
          ))}
          {candidates.length > 0 && <MenuSeparator />}
          {customOpen ? (
            <form
              className="flex items-center gap-1.5 px-2 py-1.5"
              onSubmit={(e) => {
                e.preventDefault();
                if (!customValid) return;
                onAdd(formatted);
                setCustom("");
                setCustomOpen(false);
                close();
              }}
            >
              <Input
                autoFocus
                value={custom}
                onChange={(e) => setCustom(e.target.value)}
                placeholder="es, it, pt…"
                aria-label={t("Code de langue (ISO)", "Language code (ISO)")}
                className="h-7 w-24 text-sm"
                maxLength={8}
              />
              <Button
                size="sm"
                variant="primary"
                type="submit"
                disabled={!customValid}
              >
                OK
              </Button>
            </form>
          ) : (
            <MenuItem icon="plus" onSelect={() => setCustomOpen(true)}>
              {t("Autre langue…", "Other language…")}
            </MenuItem>
          )}
        </div>
      )}
    </Popover>
  );
}

function exportProfile(profile: Profile, forWebsite: boolean) {
  const result = parseProfile(
    forWebsite ? publicProfile(profile) : profile,
    uiLang(),
  );
  if (!result.ok) {
    toast(
      profile.name.trim()
        ? `${t("Export impossible :", "Can't export:")} ${result.issues[0]}`
        : t(
            "Ajoutez d'abord votre nom : un profil exporté en a besoin.",
            "Add your name first: an exported profile needs one.",
          ),
      { tone: "error" },
    );
    return;
  }
  const body = {
    $schema: `${location.origin}/profile.schema.json`,
    ...result.profile,
  };
  const name = forWebsite
    ? "profile.json"
    : `${ascii(profile.name) || "Profil"}_${t("Profil", "Profile")}.json`;
  downloadBlob(
    new Blob([`${JSON.stringify(body, null, 2)}\n`], {
      type: "application/json",
    }),
    name,
  );
}

function ExportMenu({ profile }: { profile: Profile }) {
  return (
    <Popover
      align="end"
      button={(props) => (
        <Button icon="download" {...props}>
          {t("Exporter", "Export")}
        </Button>
      )}
    >
      {(close) => (
        <>
          <MenuItem
            icon="globe"
            hint={t(
              "profile.json, sans votre téléphone : pour votre site web",
              "profile.json, without your phone: for your website",
            )}
            onSelect={() => {
              close();
              exportProfile(profile, true);
            }}
          >
            {t("Pour un site web", "For a website")}
          </MenuItem>
          <MenuItem
            icon="lock"
            hint={t(
              "Avec le téléphone : pour vous seul",
              "With your phone: for you only",
            )}
            onSelect={() => {
              close();
              exportProfile(profile, false);
            }}
          >
            {t("Profil complet", "Full profile")}
          </MenuItem>
        </>
      )}
    </Popover>
  );
}

/** "https://www.linkedin.com/in/johndoe/" → "linkedin.com/in/johndoe". */
function labelFor(url: string) {
  try {
    const u = new URL(url);
    return `${u.hostname.replace(/^www\./, "")}${u.pathname.replace(/\/$/, "")}`.slice(
      0,
      60,
    );
  } catch {
    return url.slice(0, 60);
  }
}

const box =
  "h-8 w-full min-w-0 rounded-md border border-line bg-surface px-2.5 text-ink transition-colors hover:border-line-strong focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent-soft";

function LinkRow({ link, index }: { link: Link; index: number }) {
  const [label, setLabel] = useState(link.label);
  const [url, setUrl] = useState(link.url);
  const [error, setError] = useState(false);
  useEffect(() => setLabel(link.label), [link.label]);
  useEffect(() => {
    setUrl(link.url);
    setError(false);
  }, [link.url]);
  const set = (patch: Partial<Link>) =>
    update((p) => {
      const current = p.contact.links?.[index];
      if (current) Object.assign(current, patch);
    });
  const commitLabel = () => {
    const next = label.trim().slice(0, 60) || labelFor(link.url);
    setLabel(next);
    if (next !== link.label) set({ label: next });
  };
  const commitUrl = () => {
    const next = normalizeUrl(url);
    if (!next) return setError(true);
    setError(false);
    setUrl(next);
    if (next !== link.url) set({ url: next });
  };
  const remove = () => {
    update((p) => {
      p.contact.links = (p.contact.links ?? []).filter((_, i) => i !== index);
    });
    undoToast(t("Lien supprimé", "Link deleted"), () =>
      update((p) => {
        const links = p.contact.links ?? [];
        if (links.some((l) => l.url === link.url && l.label === link.label))
          return;
        links.splice(Math.min(index, links.length), 0, link);
        p.contact.links = links;
      }),
    );
  };
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center gap-2">
        <div className="grid min-w-0 flex-1 grid-cols-1 gap-2 sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
          <input
            value={label}
            maxLength={60}
            aria-label={t(
              `Texte du lien ${index + 1}`,
              `Link ${index + 1} text`,
            )}
            onChange={(e) => setLabel(e.target.value)}
            onBlur={commitLabel}
            className={box}
          />
          <input
            type="text"
            inputMode="url"
            value={url}
            aria-label={t(
              `Adresse du lien ${index + 1}`,
              `Link ${index + 1} address`,
            )}
            aria-invalid={error || undefined}
            onChange={(e) => setUrl(e.target.value)}
            onBlur={commitUrl}
            className={`${box} ${error ? "border-red" : ""}`}
          />
        </div>
        <IconButton
          icon="trash"
          size="sm"
          label={t(
            `Supprimer le lien ${link.label}`,
            `Delete the link ${link.label}`,
          )}
          onClick={remove}
        />
      </div>
      {error && (
        <p className="text-sm text-red">
          {t(
            "Une adresse web, comme https://exemple.be : pas encore enregistrée.",
            "A web address, like https://example.com: not saved yet.",
          )}
        </p>
      )}
    </div>
  );
}

function LinksField({ links }: { links: Link[] }) {
  const [url, setUrl] = useState("");
  const [error, setError] = useState(false);
  const add = () => {
    const next = normalizeUrl(url);
    if (!next) return setError(true);
    setError(false);
    setUrl("");
    update((p) => {
      p.contact.links = [
        ...(p.contact.links ?? []),
        { label: labelFor(next), url: next },
      ];
    });
  };
  return (
    <div>
      <FieldLabel
        htmlFor="new-link"
        hint={t(
          "LinkedIn, portfolio… Le texte est ce que montre le CV.",
          "LinkedIn, portfolio… The text is what the CV shows.",
        )}
      >
        {t("Liens", "Links")}
      </FieldLabel>
      <div className="flex flex-col gap-2">
        {links.map((link, index) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: links have no id; the index is their identity here
          <LinkRow key={index} link={link} index={index} />
        ))}
        {links.length < 10 && (
          <form
            noValidate
            className="flex items-center gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              add();
            }}
          >
            <input
              id="new-link"
              type="text"
              inputMode="url"
              value={url}
              placeholder="https://linkedin.com/in/…"
              aria-invalid={error || undefined}
              onChange={(e) => {
                setUrl(e.target.value);
                setError(false);
              }}
              className={`${box} ${error ? "border-red" : ""}`}
            />
            <Button type="submit" size="sm" icon="plus" disabled={!url.trim()}>
              {t("Ajouter", "Add")}
            </Button>
          </form>
        )}
        {error && (
          <p className="text-sm text-red">
            {t(
              "Une adresse web, comme https://exemple.be.",
              "A web address, like https://example.com.",
            )}
          </p>
        )}
      </div>
    </div>
  );
}

function jump(id: string) {
  const target = document.getElementById(id);
  target?.scrollIntoView({ behavior: "smooth", block: "start" });
  if (target?.tabIndex === -1) target.focus({ preventScroll: true });
}

export default function ProfilePage() {
  const ui = useUiLang();
  const store = useStore();
  const profile = store.profile;
  const { writing, choose: setShown } = useWriting(profile);
  const [open, setOpen] = useState<string | null>(null);
  const [fresh, setFresh] = useState<string | null>(null);
  const [renaming, setRenaming] = useState<string | null>(null);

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
      t(
        `${displayLang(code, ui)} retiré des langues du profil`,
        `${displayLang(code, ui)} removed from profile languages`,
      ),
      () =>
        update((p) => {
          p.languages = before;
        }),
    );
  };
  const hasCv = store.documents.some((d) => d.kind === "cv");
  // Something to export beyond a name: an entry, a skill group or a text.
  const hasContent = profile.sections.some((s) =>
    s.kind === "entries"
      ? s.entries.length > 0
      : s.kind === "skills"
        ? s.groups.length > 0
        : tr(s.text, writing.shown[0], writing.languages).trim() !== "",
  );
  const shown = shownIn(writing);
  const state: SectionState = { update, open, setOpen, fresh, setFresh };
  const contact = profile.contact;
  // ?import=1: back from OpenRouter's sign-in during an import.
  const [importing, setImporting] = useState(
    () => new URLSearchParams(location.search).get("import") === "1",
  );

  const imported = (next: Profile) => {
    const before = getStore().profile;
    saveProfile({ ...next, photo: before.photo });
    setImporting(false);
    undoToast(
      t(
        "Profil remplacé par celui de votre CV : relisez-le.",
        "Profile replaced by your CV's: read it through.",
      ),
      () => saveProfile(before),
    );
  };

  // Multi-language: what is left to translate across the shown languages.
  const missing =
    writing.languages.length > 1
      ? untranslated(profile, writing.shown)
      : null;
  const [visited, setVisited] = useState(0);
  const nextMissing = () => {
    const places = missing?.places ?? [];
    const place = places.find((p) => p.order > visited) ?? places[0];
    if (!place) return;
    setVisited(place.order);
    if (place.rename) setRenaming(place.rename);
    if (place.open) {
      setFresh(null);
      setOpen(place.open);
    }
    requestAnimationFrame(() => {
      const root = document.querySelector<HTMLElement>(place.selector);
      const field = root?.querySelector<HTMLElement>("[data-missing]");
      (field ?? root)?.scrollIntoView({ behavior: "smooth", block: "center" });
      field?.focus({ preventScroll: true });
    });
  };

  const parts: [string, string][] = [
    ["identity", t("Identité", "Identity")],
    ["contact", t("Coordonnées", "Contact details")],
    ...profile.sections.map((s): [string, string] => [
      `s-${s.id}`,
      shown(s.title) || t("Sans titre", "Untitled"),
    ]),
  ];

  return (
    <Page>
      <WritingContext value={writing}>
        <PageHeader
          title={t("Profil", "Profile")}
          description={t(
            "La base de tous vos CV : chacun choisit ce qu'il montre et peut reformuler sans changer le profil.",
            "The basis of all your CVs: each one picks what it shows and can reword without changing the profile.",
          )}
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
                          lang: writing === "both" ? uiLang() : writing,
                          title: t("CV principal", "Main CV"),
                        })}`,
                      ),
                    )
                  }
                >
                  {t("Créer un CV", "Create a CV")}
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
                        {t("Importer", "Import")}
                      </Button>
                    )}
                  >
                    {(close) => (
                      <>
                        <MenuItem
                          icon="sparkles"
                          hint={t(
                            "Collez son texte : une IA le range dans votre profil, sans rien inventer",
                            "Paste its text: an AI files it into your profile, without making anything up",
                          )}
                          onSelect={() => {
                            close();
                            setImporting(true);
                          }}
                        >
                          {t("Depuis un CV existant", "From an existing CV")}
                        </MenuItem>
                        <MenuItem
                          icon="upload"
                          hint={t(
                            "Un fichier .json exporté de Carnet",
                            "A .json file exported from Carnet",
                          )}
                          onSelect={() => {
                            close();
                            chooseFile();
                          }}
                        >
                          {t(
                            "Depuis un fichier de profil",
                            "From a profile file",
                          )}
                        </MenuItem>
                      </>
                    )}
                  </Popover>
                )}
              />
              {hasContent && <ExportMenu profile={profile} />}
            </>
          }
        />

        <div className="mb-4 lg:hidden">
          <Select
            aria-label={t("Aller à une partie", "Jump to a section")}
            value=""
            onChange={(e) => {
              if (e.target.value) jump(e.target.value);
            }}
          >
            <option value="">
              {t("Aller à une partie…", "Jump to a section…")}
            </option>
            {parts.map(([id, label]) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </Select>
        </div>

        <div className="grid grid-cols-1 gap-10 lg:grid-cols-[12rem_minmax(0,1fr)]">
          <nav
            aria-label={t("Parties du profil", "Profile parts")}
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
                    ? t("Langues du profil", "Profile languages")
                    : t("Langue du profil", "Profile language")}
                </span>
                <div
                  role="group"
                  aria-label={t("Langues du profil", "Profile languages")}
                  className="flex flex-wrap items-center gap-1.5"
                >
                  {writing.languages.map((code) => {
                    const active =
                      writing.shown.length === 1 && writing.shown[0] === code;
                    return (
                      <span
                        key={code}
                        className="inline-flex items-center rounded-md border border-line bg-bg"
                      >
                        <button
                          type="button"
                          aria-pressed={active}
                          onClick={() => setShown([code])}
                          className={
                            active
                              ? "h-7 rounded-l-md bg-accent-soft px-2.5 text-sm font-medium text-accent"
                              : "h-7 rounded-l-md px-2.5 text-sm text-ink-2 hover:bg-hover hover:text-ink"
                          }
                        >
                          {displayLang(code, ui)}
                        </button>
                        {writing.languages.length > 1 && (
                          <button
                            type="button"
                            aria-label={t(
                              `Retirer ${displayLang(code, ui)}`,
                              `Remove ${displayLang(code, ui)}`,
                            )}
                            onClick={() => removeLanguage(code)}
                            className="flex h-7 w-6 items-center justify-center rounded-r-md text-ink-3 hover:bg-hover hover:text-ink"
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
                      variant={writing.shown.length === 2 ? "secondary" : "ghost"}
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
                      {t("Côte à côte", "Side by side")}
                    </Button>
                  )}
                  {writing.languages.length > 2 && (
                    <Select
                      aria-label={t(
                        "Comparer côte à côte avec",
                        "Compare side by side with",
                      )}
                      value={writing.shown[1] ?? ""}
                      onChange={(e) => {
                        const target = e.target.value;
                        setShown(
                          target
                            ? [writing.shown[0], target]
                            : [writing.shown[0]],
                        );
                      }}
                      className="h-7 w-auto text-sm"
                    >
                      <option value="">
                        {t("Comparer avec…", "Compare with…")}
                      </option>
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
                </div>
              </div>
              <p className="text-sm text-ink-3">
                {writing.languages.length > 1
                  ? t(
                      "Chaque CV prend les textes de sa langue, et une autre langue où il manque une traduction.",
                      "Each CV takes texts in its language, and another language where a translation is missing.",
                    )
                  : t(
                      "Un CV dans une autre langue reprend ces textes : traduisez-les dans le CV, ou ajoutez une langue ici.",
                      "A CV in another language reuses these texts: translate them in the CV, or add a language here.",
                    )}
              </p>
              {missing &&
                (missing.count ? (
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span className="flex items-center gap-1.5 text-sm font-medium text-amber">
                      <span
                        aria-hidden="true"
                        className="size-2 rounded-full bg-amber"
                      />
                      {missing.count > 1
                        ? t(
                            `${missing.count} textes à traduire`,
                            `${missing.count} texts to translate`,
                          )
                        : t("1 texte à traduire", "1 text to translate")}
                    </span>
                    <Button
                      size="sm"
                      variant="ghost"
                      icon="arrowRight"
                      onClick={nextMissing}
                    >
                      {t("Aller au suivant", "Go to the next one")}
                    </Button>
                  </div>
                ) : (
                  <p className="flex items-center gap-1.5 text-sm font-medium text-green">
                    <Icon name="check" size="sm" />
                    {t("Tout est traduit.", "Everything is translated.")}
                  </p>
                ))}
            </div>

            <Card
              id="identity"
              title={t("Identité", "Identity")}
              description={t(
                "En haut de chaque CV.",
                "At the top of every CV.",
              )}
            >
              <div className="flex flex-col gap-4">
                <PhotoField
                  value={profile.photo}
                  onChange={(photo) => update((p) => assign(p, "photo", photo))}
                />
                <PlainField
                  label={t("Prénom et nom", "Full name")}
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
                  label={t("Titre", "Headline")}
                  hint={t(
                    "sous votre nom, par ex. « Chargée de communication »",
                    'under your name, e.g. "Communication officer"',
                  )}
                  maxLength={200}
                  value={profile.headline}
                  onChange={(headline) =>
                    update((p) => {
                      p.headline = headline ?? "";
                    })
                  }
                />
                <TextField
                  label={t("Présentation", "Summary")}
                  hint={t(
                    "quelques lignes ; chaque CV l'affiche ou non",
                    "a few lines; each CV shows it or not",
                  )}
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
              title={t("Coordonnées", "Contact details")}
              description={t(
                "Sous votre nom, sur vos CV et vos lettres.",
                "Under your name, on your CVs and letters.",
              )}
            >
              <div className="flex flex-col gap-4">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <PlainField
                    label={t("E-mail", "Email")}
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
                    label={t("Téléphone", "Phone")}
                    hint={t(
                      "chaque CV l'affiche ou non",
                      "each CV shows it or not",
                    )}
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
                    label={t("Ville", "City")}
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
                    label={t("Pays", "Country")}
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
                  label={t("Site web", "Website")}
                  value={contact.website}
                  onChange={(website) =>
                    update((p) => assign(p.contact, "website", website))
                  }
                />
                <LinksField links={contact.links ?? []} />
              </div>
            </Card>

            {profile.sections.map((section, index) => (
              <SectionBlock
                key={section.id}
                section={section}
                index={index}
                count={profile.sections.length}
                state={state}
                renaming={renaming === section.id}
                setRenaming={(on) => setRenaming(on ? section.id : null)}
              />
            ))}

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
                {t(
                  "Une nouvelle section reste masquée sur les CV existants.",
                  "A new section stays hidden on existing CVs.",
                )}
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
