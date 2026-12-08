/**
 * Controls used on the profile page: adding a profile language, exporting
 * `profile.json`, and editing the contact links list.
 */
import { cn } from "@carnet/core/cn";
import { ascii } from "@carnet/core/names";
import {
  type Link,
  type Profile,
  parseProfile,
  publicProfile,
} from "@carnet/core/profile";
import { docLangs, isLang, type Lang } from "@carnet/core/text";
import { useEffect, useState } from "react";
import { displayLang } from "~/components/lang-select";
import {
  MenuItem,
  MenuSeparator,
  Popover,
  toast,
  undoToast,
} from "~/components/overlays";
import { Button, IconButton, Input } from "~/components/ui";
import { t, uiLang, useUiLang } from "~/i18n";
import { downloadBlob, getBlob } from "~/lib/files";
import { blobToDataUrl } from "~/lib/photos";
import { FieldLabel, normalizeUrl } from "./fields";
import styles from "./fields.module.css";
import type { Update } from "./section-items";

/** Add a new language to the profile (built-in FR/EN/NL/DE or any BCP-47 code). */
export function AddLanguageMenu({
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
          {t("preset.languages.add")}
        </Button>
      )}
    >
      {(close) => (
        <div className={styles.langMenu}>
          {candidates.map((code) => (
            <MenuItem
              key={code}
              onSelect={() => {
                close();
                setCustomOpen(false);
                onAdd(code);
              }}
            >
              <span className={styles.langOption}>
                <span className={styles.langCode}>{code}</span>
                <span>{displayLang(code, ui)}</span>
              </span>
            </MenuItem>
          ))}
          {candidates.length > 0 && <MenuSeparator />}
          {customOpen ? (
            <form
              className={styles.customLangForm}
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
                aria-label={t("langSelect.languageCodeIso")}
                className={styles.customLangInput}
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
              {t("langSelect.otherLanguage")}
            </MenuItem>
          )}
        </div>
      )}
    </Popover>
  );
}

async function exportProfile(
  profile: Profile,
  photoSha: string,
  forWebsite: boolean,
) {
  let withPhoto = profile;
  if (photoSha) {
    const blob = await getBlob(photoSha).catch(() => undefined);
    if (blob) {
      withPhoto = { ...profile, photo: await blobToDataUrl(blob) };
    }
  }
  const result = parseProfile(
    forWebsite ? publicProfile(withPhoto) : withPhoto,
    uiLang(),
  );
  if (!result.ok) {
    toast(
      profile.name.trim()
        ? `${t("profile.cantExport")} ${result.issues[0]}`
        : t("profile.addYourNameFirstAn"),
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
    : `${ascii(profile.name) || "Profil"}_${t("nav.profile")}.json`;
  downloadBlob(
    new Blob([`${JSON.stringify(body, null, 2)}\n`], {
      type: "application/json",
    }),
    name,
  );
}

export function ExportMenu({
  profile,
  photoSha,
}: {
  profile: Profile;
  photoSha: string;
}) {
  return (
    <Popover
      align="end"
      button={(props) => (
        <Button icon="download" {...props}>
          {t("profile.export")}
        </Button>
      )}
    >
      {(close) => (
        <>
          <MenuItem
            icon="globe"
            hint={t("profile.profileJsonWithoutYourPhone")}
            onSelect={() => {
              close();
              void exportProfile(profile, photoSha, true);
            }}
          >
            {t("profile.forAWebsite")}
          </MenuItem>
          <MenuItem
            icon="lock"
            hint={t("profile.withYourPhoneForYou")}
            onSelect={() => {
              close();
              void exportProfile(profile, photoSha, false);
            }}
          >
            {t("profile.fullProfile")}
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

const box = cn(styles.box, styles.lineBox);

function LinkRow({
  link,
  index,
  update,
}: {
  link: Link;
  index: number;
  update: Update;
}) {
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
    undoToast(t("profile.linkDeleted"), () =>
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
    <div className={styles.linkRowWrap}>
      <div className={styles.linkRow}>
        <div className={styles.linkInputs}>
          <input
            value={label}
            maxLength={60}
            aria-label={t("profile.linkText", { value: index + 1 })}
            onChange={(e) => setLabel(e.target.value)}
            onBlur={commitLabel}
            className={box}
          />
          <input
            type="text"
            inputMode="url"
            value={url}
            aria-label={t("profile.linkAddress", { value: index + 1 })}
            aria-invalid={error || undefined}
            onChange={(e) => setUrl(e.target.value)}
            onBlur={commitUrl}
            className={cn(box, error && styles.errorBorder)}
          />
        </div>
        <IconButton
          icon="trash"
          size="sm"
          label={t("profile.deleteTheLink", { label: link.label })}
          onClick={remove}
        />
      </div>
      {error && (
        <p className={styles.errorInline}>
          {t("profile.aWebAddressLikeHttps")}
        </p>
      )}
    </div>
  );
}

export function LinksField({
  links,
  update,
}: {
  links: Link[];
  update: Update;
}) {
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
        hint={t("profile.linkedinPortfolioTheTextIs")}
      >
        {t("profile.links")}
      </FieldLabel>
      <div className={styles.listStackMd}>
        {links.map((link, index) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: links have no id; the index is their identity here
          <LinkRow key={index} link={link} index={index} update={update} />
        ))}
        {links.length < 10 && (
          <form
            noValidate
            className={styles.linkRow}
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
              className={cn(box, error && styles.errorBorder)}
            />
            <Button type="submit" size="sm" icon="plus" disabled={!url.trim()}>
              {t("common.add")}
            </Button>
          </form>
        )}
        {error && (
          <p className={styles.errorInline}>
            {t("profile.aWebAddressLikeHttps2")}
          </p>
        )}
      </div>
    </div>
  );
}
