/**
 * Every change to the data goes through here: each action changes the store
 * (store.ts), which shows it at once and saves it in the background. So an
 * action is synchronous: it returns its result, or throws when the input is
 * wrong. Only the ones that read a file or replace everything wait.
 */
import { isSafeLink } from "@carnet/core/format";
import { labelsFor } from "@carnet/core/labels";
import { attachmentFileName, extensionOf, stem } from "@carnet/core/names";
import {
  type Entry,
  parseProfile,
  type Section,
  type SkillGroup,
} from "@carnet/core/profile";
import { t, uiLang } from "~/i18n";
import { today } from "./dates";
import { freezeDocument, newCv, newLetter, pdfName } from "./docs";
import { putBlob, putBlobWithSha, sha256 } from "./files";
import { askPersistence } from "./meta";
import { cachePhotoBlob, parsePhotoDataUrl } from "./photos";
import { type Adopt, adoptInProfile } from "./profile";
import { pruneSnapshots, stripProfilePhoto } from "./snapshots";
import {
  emptyStore,
  findApplication,
  findDoc,
  getStore,
  mutate,
  newId,
  now,
  replaceStore,
} from "./store";
import {
  type Activity,
  type AppEvent,
  type Application,
  type ApplicationKind,
  type CvDoc,
  type Doc,
  type FileOwner,
  type FileRecord,
  type FrozenSnapshot,
  fileActivityId,
  fileApplicationId,
  fileDocumentId,
  isLibraryFile,
  type Lang,
  type LetterDoc,
  type NextStep,
  type Profile,
  type Settings,
  type Status,
} from "./types";
import { eventInfo } from "./vocab";

const clean = (value: unknown) =>
  typeof value === "string" ? value.trim() : "";

function cleanOfferUrl(value: unknown) {
  const raw = clean(value);
  if (!raw) return "";
  const normalized = /^https?:\/\//i.test(raw)
    ? raw
    : /^(www\.)?[a-z0-9-]+(\.[a-z0-9-]+)+(\/\S*)?$/i.test(raw)
      ? `https://${raw}`
      : raw;
  return isSafeLink(normalized) ? normalized : "";
}

export function createApplication(input: {
  company: string;
  position: string;
  offerUrl?: string;
  kind: ApplicationKind;
  location?: string;
  channel?: string;
  contact?: string;
  lang?: Lang;
  description?: string;
  appliedOn?: string;
}) {
  const company = clean(input.company);
  if (!company) throw new Error(t("actions.theCompanyNameIsNeeded"));
  const id = mutate((store) => {
    const stamp = now();
    const application: Application = {
      id: newId(),
      company,
      position: clean(input.position),
      location: clean(input.location),
      contact: clean(input.contact),
      kind: input.kind,
      channel: clean(input.channel),
      lang: input.lang ?? uiLang(),
      offerUrl: cleanOfferUrl(input.offerUrl),
      reference: "",
      description: clean(input.description),
      offer: null,
      status: input.appliedOn ? "sent" : "preparing",
      appliedOn: clean(input.appliedOn),
      next: null,
      notes: "",
      events: [],
      createdAt: stamp,
      updatedAt: stamp,
    };
    store.applications.push(application);
    return application.id;
  });
  return id;
}

type ApplicationPatch = Partial<
  Omit<Application, "id" | "events" | "createdAt" | "updatedAt">
>;

export function updateApplication(id: string, patch: ApplicationPatch) {
  if ("company" in patch && !clean(patch.company))
    throw new Error(t("actions.theCompanyNameIsNeeded"));
  mutate((store) => {
    const application = findApplication(store, id);
    for (const [key, value] of Object.entries(patch)) {
      const next =
        key === "offerUrl"
          ? cleanOfferUrl(value)
          : typeof value === "string"
            ? value.trim()
            : value;
      (application as unknown as Record<string, unknown>)[key] = next;
    }
    application.updatedAt = now();
  });
}

export function setStatus(id: string, status: Status) {
  updateApplication(id, { status });
}

export function setNextStep(id: string, next: NextStep | null) {
  updateApplication(id, {
    next:
      next && (next.date || next.note.trim())
        ? { date: next.date, note: next.note.trim() }
        : null,
  });
}

export interface ApplicationSnapshot {
  application: Application;
  documents: Doc[];
  files: FileRecord[];
  snapshots: Record<string, FrozenSnapshot>;
}

export function deleteApplication(id: string): ApplicationSnapshot {
  const snapshot = mutate((store) => {
    const application = findApplication(store, id);
    const documents = store.documents.filter((d) => d.applicationId === id);
    const files = store.files.filter((f) => fileApplicationId(f) === id);
    const snapshots: Record<string, FrozenSnapshot> = {};
    for (const doc of documents) {
      const sid = doc.frozen?.snapshotId;
      if (sid && store.snapshots[sid])
        snapshots[sid] = structuredClone(store.snapshots[sid]);
    }
    store.applications = store.applications.filter((a) => a.id !== id);
    store.documents = store.documents.filter((d) => d.applicationId !== id);
    store.files = store.files.filter((f) => fileApplicationId(f) !== id);
    pruneSnapshots(store);
    return { application, documents, files, snapshots };
  });
  return snapshot;
}

export function restoreApplication(snapshot: ApplicationSnapshot) {
  mutate((store) => {
    if (store.applications.some((a) => a.id === snapshot.application.id))
      return;
    store.applications.push(snapshot.application);
    store.documents.push(...snapshot.documents);
    store.files.push(...snapshot.files);
    for (const [sid, snap] of Object.entries(snapshot.snapshots))
      store.snapshots[sid] ??= snap;
  });
}

/** Log an event; answers move the status forward. Returns the new status if changed. */
export function addEvent(
  applicationId: string,
  input: Omit<AppEvent, "id">,
): Status | null {
  const changed = mutate((store) => {
    const application = findApplication(store, applicationId);
    application.events.push({
      id: newId(),
      date: input.date || today(),
      time: clean(input.time),
      place: clean(input.place),
      kind: input.kind,
      note: clean(input.note),
    });
    let next: Status | null = null;
    const target = eventInfo[input.kind].status;
    const isOpen = ["preparing", "sent", "on_hold", "in_process"].includes(
      application.status,
    );
    if (target && target !== application.status) {
      if (
        target === "in_process"
          ? isOpen && application.status !== "in_process"
          : true
      )
        next = target;
    }
    if (input.kind === "acknowledged" && application.status === "preparing")
      next = "sent";
    if (next) application.status = next;
    if (!application.appliedOn && application.status !== "preparing")
      application.appliedOn = input.date || today();
    if (input.kind === "followup" && application.next) application.next = null;
    application.updatedAt = now();
    return next;
  });
  return changed;
}

export function updateEvent(
  applicationId: string,
  eventId: string,
  patch: Partial<Omit<AppEvent, "id">>,
) {
  mutate((store) => {
    const application = findApplication(store, applicationId);
    const event = application.events.find((e) => e.id === eventId);
    if (!event) throw new Error(t("actions.eventNotFound"));
    Object.assign(event, patch);
    application.updatedAt = now();
  });
}

export function deleteEvent(applicationId: string, eventId: string) {
  const removed = mutate((store) => {
    const application = findApplication(store, applicationId);
    const index = application.events.findIndex((e) => e.id === eventId);
    if (index < 0) throw new Error(t("actions.eventNotFound"));
    const [event] = application.events.splice(index, 1);
    application.updatedAt = now();
    return { event, index };
  });
  return removed;
}

export function restoreEvent(
  applicationId: string,
  removed: { event: AppEvent; index: number },
) {
  mutate((store) => {
    const application = findApplication(store, applicationId);
    if (application.events.some((e) => e.id === removed.event.id)) return;
    const index = Math.min(removed.index, application.events.length);
    application.events.splice(index, 0, removed.event);
    application.updatedAt = now();
  });
}

export interface FollowUpSnapshot {
  applicationId: string;
  eventId: string;
  prevNext: NextStep | null;
  prevStatus: Status;
  prevAppliedOn: string;
}

/** "J'ai relancé": log a follow-up today and clear the next step. */
export function followedUp(applicationId: string, note = ""): FollowUpSnapshot {
  return mutate((store) => {
    const application = findApplication(store, applicationId);
    const snapshot: FollowUpSnapshot = {
      applicationId,
      eventId: newId(),
      prevNext: application.next ? structuredClone(application.next) : null,
      prevStatus: application.status,
      prevAppliedOn: application.appliedOn,
    };
    application.events.push({
      id: snapshot.eventId,
      date: today(),
      time: "",
      place: "",
      kind: "followup",
      note: clean(note),
    });
    if (application.next) application.next = null;
    if (!application.appliedOn && application.status !== "preparing")
      application.appliedOn = today();
    application.updatedAt = now();
    return snapshot;
  });
}

export function undoFollowUp(snapshot: FollowUpSnapshot) {
  mutate((store) => {
    const application = findApplication(store, snapshot.applicationId);
    application.events = application.events.filter(
      (e) => e.id !== snapshot.eventId,
    );
    application.next = snapshot.prevNext;
    application.status = snapshot.prevStatus;
    application.appliedOn = snapshot.prevAppliedOn;
    application.updatedAt = now();
  });
}

export interface SentSnapshot {
  application: Application;
  documents: Doc[];
  createdDocIds: string[];
  createdFileIds: string[];
}

export function markSent(
  applicationId: string,
  input: {
    date: string;
    channel: string;
    documentIds: string[];
    /** A CV to copy for this application (when none is linked). */
    cvTemplateId?: string;
    /** Pre-uploaded PDF blobs keyed by documentId (or "template" for cvTemplateId). */
    documentPdfs?: Record<string, { sha: string; size: number; mime: string }>;
    attachments: {
      label: string;
      sha: string;
      name: string;
      size: number;
      mime: string;
    }[];
    remindOn: string;
  },
): SentSnapshot {
  const date = input.date || today();
  return mutate((store) => {
    const application = findApplication(store, applicationId);
    const beforeApplication = structuredClone(application);
    const beforeDocuments = input.documentIds.map((docId) =>
      structuredClone(findDoc(store, docId)),
    );
    const createdDocIds: string[] = [];
    const createdFileIds: string[] = [];
    const documentIds = [...input.documentIds];
    let templateDocId = "";
    if (input.cvTemplateId) {
      const template = findDoc(store, input.cvTemplateId) as CvDoc;
      const doc = newCv({
        profile: store.profile,
        accent: store.settings.defaultAccent,
        from: template,
        application,
        lang: template.lang,
      });
      doc.title = `CV – ${application.company}`;
      store.documents.push(doc);
      documentIds.push(doc.id);
      createdDocIds.push(doc.id);
      templateDocId = doc.id;
    }
    // Each document is frozen as sent: it prints the same forever. Its PDF
    // waits in the application, for the person to add the one they sent.
    for (const docId of documentIds) {
      const doc = findDoc(store, docId);
      doc.sentAt = date;
      doc.frozen = doc.frozen ?? freezeDocument(store, doc.kind);
      doc.applicationId = applicationId;
      doc.updatedAt = now();
      const uploaded =
        input.documentPdfs?.[docId] ??
        (docId === templateDocId ? input.documentPdfs?.template : undefined);
      const existing = store.files.find(
        (f) =>
          fileDocumentId(f) === doc.id &&
          fileApplicationId(f) === applicationId,
      );
      if (existing) {
        if (uploaded && !existing.sha) {
          existing.sha = uploaded.sha;
          existing.size = uploaded.size;
          existing.mime = uploaded.mime || "application/pdf";
        }
      } else {
        const fileId = newId();
        createdFileIds.push(fileId);
        store.files.push({
          id: fileId,
          owner: {
            kind: "application",
            applicationId,
            role: "sent",
            documentId: doc.id,
          },
          label:
            doc.kind === "cv"
              ? `CV (${doc.lang.toUpperCase()})`
              : labelsFor(doc.lang).letterKind,
          name: pdfName(doc, store.profile, application),
          sha: uploaded?.sha ?? "",
          size: uploaded?.size ?? 0,
          mime: uploaded?.mime || "application/pdf",
          date,
          createdAt: now(),
        });
      }
    }
    for (const attachment of input.attachments) {
      const fileId = newId();
      createdFileIds.push(fileId);
      store.files.push({
        id: fileId,
        owner: { kind: "application", applicationId, role: "sent" },
        label: attachment.label,
        name: attachment.name,
        sha: attachment.sha,
        size: attachment.size,
        mime: attachment.mime,
        date,
        createdAt: now(),
      });
    }
    application.appliedOn = date;
    if (clean(input.channel)) application.channel = clean(input.channel);
    if (application.status === "preparing") application.status = "sent";
    if (input.remindOn)
      application.next = {
        date: input.remindOn,
        note: t("actions.followUpIfNoNews"),
      };
    application.updatedAt = now();
    return {
      application: beforeApplication,
      documents: beforeDocuments,
      createdDocIds,
      createdFileIds,
    };
  });
}

export function restoreSent(snapshot: SentSnapshot) {
  mutate((store) => {
    const idx = store.applications.findIndex(
      (a) => a.id === snapshot.application.id,
    );
    if (idx >= 0) store.applications[idx] = snapshot.application;
    store.documents = store.documents.filter(
      (d) => !snapshot.createdDocIds.includes(d.id),
    );
    for (const before of snapshot.documents) {
      const i = store.documents.findIndex((d) => d.id === before.id);
      if (i >= 0) store.documents[i] = before;
    }
    store.files = store.files.filter(
      (f) => !snapshot.createdFileIds.includes(f.id),
    );
    pruneSnapshots(store);
  });
}

export function createActivity(input: Partial<Activity>) {
  const id = mutate((store) => {
    const stamp = now();
    const activity: Activity = {
      id: newId(),
      date: input.date || today(),
      time: clean(input.time),
      place: clean(input.place),
      kind: input.kind ?? "appointment",
      organisation: clean(input.organisation),
      title: clean(input.title),
      detail: clean(input.detail),
      outcome: clean(input.outcome),
      createdAt: stamp,
      updatedAt: stamp,
    };
    store.activities.push(activity);
    return activity.id;
  });
  return id;
}

export function updateActivity(
  id: string,
  patch: Partial<Omit<Activity, "id" | "createdAt" | "updatedAt">>,
) {
  if ("date" in patch && !clean(patch.date))
    throw new Error(t("actions.aDateIsNeeded"));
  mutate((store) => {
    const activity = store.activities.find((a) => a.id === id);
    if (!activity) throw new Error(t("actions.activityNotFound"));
    for (const [key, value] of Object.entries(patch))
      (activity as unknown as Record<string, unknown>)[key] =
        typeof value === "string" ? value.trim() : value;
    activity.updatedAt = now();
  });
}

export function deleteActivity(id: string) {
  const snapshot = mutate((store) => {
    const activity = store.activities.find((a) => a.id === id);
    if (!activity) throw new Error(t("actions.activityNotFound"));
    const files = store.files.filter((f) => fileActivityId(f) === id);
    store.activities = store.activities.filter((a) => a.id !== id);
    store.files = store.files.filter((f) => fileActivityId(f) !== id);
    return { activity, files };
  });
  return snapshot;
}

export function restoreActivity(snapshot: {
  activity: Activity;
  files: FileRecord[];
}) {
  mutate((store) => {
    if (store.activities.some((a) => a.id === snapshot.activity.id)) return;
    store.activities.push(snapshot.activity);
    for (const file of snapshot.files)
      if (!store.files.some((f) => f.id === file.id)) store.files.push(file);
  });
}

export function createCv(input: {
  fromId?: string | null;
  applicationId?: string | null;
  lang?: Lang;
  title?: string;
}) {
  const id = mutate((store) => {
    const from = input.fromId ? (findDoc(store, input.fromId) as CvDoc) : null;
    const application = input.applicationId
      ? findApplication(store, input.applicationId)
      : null;
    const doc = newCv({
      profile: store.profile,
      accent: store.settings.defaultAccent,
      from,
      application,
      lang: input.lang,
      title: input.title,
    });
    store.documents.push(doc);
    return doc.id;
  });
  return id;
}

export function createLetter(input: {
  fromId?: string | null;
  applicationId?: string | null;
  lang?: Lang;
  title?: string;
}) {
  const id = mutate((store) => {
    const from = input.fromId
      ? (findDoc(store, input.fromId) as LetterDoc)
      : null;
    const application = input.applicationId
      ? findApplication(store, input.applicationId)
      : null;
    const doc = newLetter(store.profile, {
      accent: store.settings.defaultAccent,
      from,
      application,
      lang: input.lang,
      title: input.title,
    });
    store.documents.push(doc);
    return doc.id;
  });
  return id;
}

/** A fresh, editable copy (not linked, not sent). */
export function duplicateDoc(id: string) {
  const copyId = mutate((store) => {
    const doc = findDoc(store, id);
    const stamp = now();
    const copy: Doc = {
      ...structuredClone(doc),
      id: newId(),
      title: `${doc.title} (${t("actions.copy")})`,
      applicationId: doc.sentAt ? null : doc.applicationId,
      sentAt: "",
      frozen: null,
      createdAt: stamp,
      updatedAt: stamp,
    } as Doc;
    store.documents.push(copy);
    return copy.id;
  });
  return copyId;
}

export interface DocSnapshot {
  doc: Doc;
  files: FileRecord[];
  snapshot?: { id: string; data: FrozenSnapshot };
}

export function deleteDoc(id: string): DocSnapshot {
  const snapshot = mutate((store) => {
    const doc = findDoc(store, id);
    const files = store.files.filter((f) => fileDocumentId(f) === id);
    const sid = doc.frozen?.snapshotId;
    const savedSnap =
      sid && store.snapshots[sid]
        ? { id: sid, data: structuredClone(store.snapshots[sid]) }
        : undefined;
    store.documents = store.documents.filter((d) => d.id !== id);
    store.files = store.files.filter((f) => fileDocumentId(f) !== id);
    pruneSnapshots(store);
    return { doc, files, snapshot: savedSnap };
  });
  return snapshot;
}

export function restoreDoc(snapshot: DocSnapshot) {
  mutate((store) => {
    if (!store.documents.some((d) => d.id === snapshot.doc.id))
      store.documents.push(snapshot.doc);
    if (snapshot.snapshot)
      store.snapshots[snapshot.snapshot.id] ??= snapshot.snapshot.data;
    for (const file of snapshot.files)
      if (!store.files.some((f) => f.id === file.id)) store.files.push(file);
  });
}

export function linkDoc(id: string, applicationId: string | null) {
  mutate((store) => {
    const doc = findDoc(store, id);
    // A sent document stays where it was sent; one sent without a known
    // application (imported) can still be attached, with its PDFs.
    if (doc.sentAt && doc.applicationId)
      throw new Error(t("actions.aSentDocumentStaysWith"));
    if (doc.sentAt && !applicationId)
      throw new Error(t("actions.chooseAnApplication"));
    doc.applicationId = applicationId;
    doc.updatedAt = now();
    if (doc.sentAt && applicationId)
      for (const file of store.files)
        if (file.owner.kind === "document" && file.owner.documentId === id) {
          file.owner = {
            kind: "application",
            applicationId,
            role: "sent",
            documentId: id,
          };
        }
  });
}

export function renameDoc(id: string, title: string) {
  mutate((store) => {
    const doc = findDoc(store, id);
    doc.title = title.trim() || doc.title;
    doc.updatedAt = now();
  });
}

/**
 * Keep a file under its clean name. With `fillId`, the file is the one a
 * record was waiting for: every record waiting for an attachment with the
 * same label gets it too (an internship evaluation, sent with several
 * applications, is added once), and it is offered at every future send. A
 * document's PDF only fills its own record.
 */
export async function uploadFile(input: {
  file: File;
  role?: "sent" | "evidence" | "library";
  label?: string;
  applicationId?: string | null;
  activityId?: string | null;
  date?: string;
  fillId?: string;
}) {
  const file = input.file;
  if (file.size === 0) throw new Error(t("common.emptyFile"));
  const { sha, size } = await putBlob(file);
  const ownerName = getStore().profile.name;
  const extension = extensionOf(file.name);
  return mutate((store) => {
    const target = input.fillId
      ? store.files.find((f) => f.id === input.fillId)
      : null;
    if (input.fillId && !target) throw new Error(t("common.fileNotFound"));
    const targetDocId = target ? fileDocumentId(target) : null;
    const label = target?.label || clean(input.label) || stem(file.name);
    const patch = {
      name: targetDocId
        ? (target?.name ?? attachmentFileName(ownerName, label, extension))
        : attachmentFileName(ownerName, label, extension),
      sha,
      size,
      mime: file.type || "application/octet-stream",
    };
    if (target && targetDocId) {
      Object.assign(target, patch);
      return 1;
    }
    if (target) {
      const targets = store.files.filter(
        (f) => !f.sha && !fileDocumentId(f) && f.label === target.label,
      );
      for (const record of targets) Object.assign(record, patch);
      if (!store.files.some((f) => isLibraryFile(f) && f.label === label))
        store.files.push({
          ...target,
          ...patch,
          id: newId(),
          owner: { kind: "library" },
          createdAt: now(),
        });
      return targets.length;
    }
    let owner: FileOwner;
    if (input.applicationId) {
      owner = {
        kind: "application",
        applicationId: input.applicationId,
        role: input.role === "evidence" ? "evidence" : "sent",
      };
    } else if (input.activityId) {
      owner = { kind: "activity", activityId: input.activityId };
    } else {
      owner = { kind: "library" };
    }
    store.files.push({
      id: newId(),
      owner,
      label,
      ...patch,
      date: clean(input.date) || today(),
      createdAt: now(),
    });
    return 1;
  });
}

/** Promote an existing attachment into the reusable library (Documents › Reusable attachments). */
export function addToLibrary(fileId: string): FileRecord | null {
  return mutate((store) => {
    const source = store.files.find((f) => f.id === fileId);
    if (!source?.sha || isLibraryFile(source)) return null;
    if (store.files.some((f) => isLibraryFile(f) && f.sha === source.sha))
      return null;
    const record: FileRecord = {
      id: newId(),
      owner: { kind: "library" },
      label: source.label,
      name: source.name,
      sha: source.sha,
      size: source.size,
      mime: source.mime,
      date: "",
      createdAt: now(),
    };
    store.files.push(record);
    return record;
  });
}

/** The name a file added here takes from its label (not a document's PDF). */
export function nameFromLabel(owner: string, file: FileRecord, label: string) {
  if (!file.sha || fileDocumentId(file)) return undefined;
  return attachmentFileName(owner, label, extensionOf(file.name));
}

export function renameFile(id: string, label: string) {
  mutate((store) => {
    const file = store.files.find((f) => f.id === id);
    if (!file) throw new Error(t("common.fileNotFound"));
    file.label = label.trim() || file.label;
    const name = nameFromLabel(store.profile.name, file, file.label);
    if (name) file.name = name;
  });
}

export function deleteFile(id: string) {
  const removed = mutate((store) => {
    const file = store.files.find((f) => f.id === id);
    if (!file) throw new Error(t("common.fileNotFound"));
    store.files = store.files.filter((f) => f.id !== id);
    return file;
  });
  return removed;
}

export function restoreFile(file: FileRecord) {
  mutate((store) => {
    if (!store.files.some((f) => f.id === file.id)) store.files.push(file);
  });
}

export function updateSettings(patch: Partial<Settings>) {
  mutate((store) => {
    Object.assign(store.settings, patch);
  });
}

/** A favourite document colour, offered in the editor. */
export function addAccent(hex: string) {
  mutate((store) => {
    const value = hex.toLowerCase();
    if (store.settings.accents.includes(value)) return;
    if (store.settings.accents.length >= 24)
      throw new Error(t("actions.maximum24FavouriteColoursRemove"));
    store.settings.accents.push(value);
  });
}

/** Forget a favourite; documents in that colour keep it. The last one stays. */
export function removeAccent(hex: string) {
  mutate((store) => {
    const settings = store.settings;
    const rest = settings.accents.filter((a) => a !== hex);
    if (!rest.length) return;
    settings.accents = rest;
    if (settings.defaultAccent === hex) settings.defaultAccent = rest[0];
  });
}

export function updateReportSettings(patch: Partial<Settings["report"]>) {
  mutate((store) => {
    Object.assign(store.settings.report, patch);
  });
}

/**
 * The first start (Bienvenue): an empty Carnet around this profile. The
 * browser is then asked to keep the data (persistent storage).
 */
export async function startWith(profile: Profile, lang: Lang) {
  let photoSha = "";
  if (profile.photo) {
    const parsed = parsePhotoDataUrl(profile.photo);
    if (parsed) {
      photoSha = await sha256(parsed.bytes);
      const blob = new Blob([parsed.bytes as BlobPart], { type: parsed.mime });
      await putBlobWithSha(photoSha, blob);
      cachePhotoBlob(photoSha, blob);
    }
  }
  await replaceStore({
    ...emptyStore(lang),
    profile: { ...stripProfilePhoto(profile), updated: now() },
    photoSha,
    startedAt: now(),
  });
  void askPersistence().catch(() => {});
}

/** Store a cropped profile photo in IndexedDB ("files") and link its SHA-256. */
export async function setProfilePhoto(blob: Blob): Promise<string> {
  const { sha } = await putBlob(blob);
  cachePhotoBlob(sha, blob);
  mutate((store) => {
    store.photoSha = sha;
    store.profile.updated = now();
  });
  return sha;
}

/** Remove the profile photo reference (returns previous SHA for Undo). */
export function removeProfilePhoto(): string {
  return mutate((store) => {
    const before = store.photoSha;
    store.photoSha = "";
    store.profile.updated = now();
    return before;
  });
}

/** Restore a removed profile photo reference (blob stays until next startup GC). */
export function restoreProfilePhoto(sha: string) {
  mutate((store) => {
    store.photoSha = sha;
    store.profile.updated = now();
  });
}

/** Replace the profile (the profile editor saves as one types). */
export function saveProfile(profile: Profile) {
  mutate((store) => {
    store.profile = { ...stripProfilePhoto(profile), updated: now() };
  });
}

/** Mutate the profile safely (validates before saving) and return the updated profile. */
export function editProfile(
  change: (profile: Profile) => void,
): { ok: true; profile: Profile } | { ok: false; issue: string } {
  const next = structuredClone(getStore().profile);
  change(next);
  const check = parseProfile({ ...next, name: next.name || "?" }, uiLang());
  if (!check.ok) return { ok: false, issue: check.issues[0] };
  const stamped: Profile = { ...stripProfilePhoto(next), updated: now() };
  mutate((store) => {
    store.profile = stamped;
  });
  return { ok: true, profile: stamped };
}

/** Add a new section to the profile and return the updated profile. */
export function addProfileSection(section: Section) {
  return editProfile((p) => {
    if (p.sections.length >= 20) return;
    p.sections.push(section);
  });
}

/** Add a new entry to an entries section in the profile and return the updated profile. */
export function addProfileEntry(sectionId: string, entry: Entry) {
  return editProfile((p) => {
    const s = p.sections.find((x) => x.id === sectionId);
    if (s?.kind === "entries" && s.entries.length < 60)
      s.entries.unshift(entry);
  });
}

/** Add a new skill group to a skills section in the profile and return the updated profile. */
export function addProfileSkillGroup(sectionId: string, group: SkillGroup) {
  return editProfile((p) => {
    const s = p.sections.find((x) => x.id === sectionId);
    if (s?.kind === "skills" && s.groups.length < 30) s.groups.push(group);
  });
}

/**
 * Save a document's content (the editor, on every change). Its name and its
 * application stay as they are: renameDoc and linkDoc change them, perhaps
 * while this copy was being edited, here or in another tab.
 */
export function saveDoc(doc: Doc) {
  mutate((store) => {
    const index = store.documents.findIndex((d) => d.id === doc.id);
    if (index < 0) return;
    const current = store.documents[index];
    if (current.sentAt) return;
    store.documents[index] = {
      ...doc,
      title: current.title,
      applicationId: current.applicationId,
      updatedAt: now(),
    };
  });
}

/** Put wordings of a document into the profile ("Reprendre dans le profil"). */
export function adoptWordings(adopt: Adopt[]) {
  return mutate((store) => {
    const missed = adoptInProfile(store.profile, adopt);
    store.profile.updated = now();
    return missed;
  });
}

/**
 * A point written in one CV becomes a point of the profile entry
 * ("Reprendre dans le profil"). Returns its id, or null when the entry is
 * gone or full.
 */
export function adoptBullet(
  sectionId: string,
  entryId: string,
  lang: Lang,
  text: string,
): string | null {
  return mutate((store) => {
    const section = store.profile.sections.find((s) => s.id === sectionId);
    const entry =
      section?.kind === "entries"
        ? section.entries.find((e) => e.id === entryId)
        : undefined;
    const highlights = entry?.highlights ?? [];
    if (!entry || highlights.length >= 30) return null;
    const id = newId(highlights.map((h) => h.id));
    entry.highlights = [...highlights, { id, text: { [lang]: text.trim() } }];
    store.profile.updated = now();
    return id;
  });
}

/** The OfferSummary of an application, once the person confirmed it. */
export function saveOffer(applicationId: string, offer: Application["offer"]) {
  mutate((store) => {
    const application = findApplication(store, applicationId);
    application.offer = offer;
    application.updatedAt = now();
  });
}
