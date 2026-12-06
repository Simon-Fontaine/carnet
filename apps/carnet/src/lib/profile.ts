/** Changes to the profile that come from documents ("Reprendre dans le profil"). */
import type { Profile, ProfileText } from "@carnet/core/profile";
import { withLang } from "@carnet/core/text";
import type { Lang } from "./types";

export interface Adopt {
  key: string;
  lang: Lang;
  text: string;
}

const set = (current: ProfileText | undefined, lang: Lang, text: string) =>
  withLang(current, lang, text) as ProfileText;

/**
 * Put wordings adapted in a document back into the profile: headline,
 * summary, section titles, entry fields, bullets, skill group names and text
 * sections (keys as in packages/core/src/cv.ts). Returns the keys it could
 * not place (a bullet that exists only in the CV, for instance).
 */
export function adoptInProfile(profile: Profile, items: Adopt[]): string[] {
  const missed: string[] = [];
  for (const item of items) {
    const { key, lang, text } = item;
    if (key === "headline") {
      profile.headline = set(profile.headline, lang, text);
      continue;
    }
    if (key === "summary") {
      profile.summary = set(profile.summary, lang, text);
      continue;
    }
    if (key.startsWith("title:")) {
      const section = profile.sections.find((s) => s.id === key.slice(6));
      if (section) section.title = set(section.title, lang, text);
      else missed.push(key);
      continue;
    }
    const [sid, id, field, bullet] = key.split(":");
    const section = profile.sections.find((s) => s.id === sid);
    if (section?.kind === "text" && id === "text") {
      section.text = set(section.text, lang, text);
      continue;
    }
    if (section?.kind === "skills") {
      const group = section.groups.find((g) => g.id === id);
      if (group && field === "name") group.name = set(group.name, lang, text);
      else missed.push(key);
      continue;
    }
    if (section?.kind !== "entries") {
      missed.push(key);
      continue;
    }
    const entry = section.entries.find((e) => e.id === id);
    if (!entry) {
      missed.push(key);
      continue;
    }
    if (field === "b") {
      const highlight = entry.highlights?.find((h) => h.id === bullet);
      if (highlight) highlight.text = set(highlight.text, lang, text);
      else missed.push(key);
    } else if (
      field === "title" ||
      field === "subtitle" ||
      field === "note" ||
      field === "summary"
    )
      entry[field] = set(entry[field], lang, text);
    else missed.push(key);
  }
  return missed;
}
