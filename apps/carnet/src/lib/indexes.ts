/**
 * WeakMap-cached O(1) lookup indexes built lazily per immutable `Store`
 * snapshot, avoiding repeated linear scans across applications, documents,
 * activities, and files.
 */
import { useStore } from "./store";
import {
  type Application,
  type Doc,
  type FileRecord,
  fileActivityId,
  fileApplicationId,
  fileDocumentId,
  isLibraryFile,
  type Store,
} from "./types";

export interface StoreIndexes {
  applicationsById: ReadonlyMap<string, Application>;
  documentsById: ReadonlyMap<string, Doc>;
  documentsByApplication: ReadonlyMap<string, readonly Doc[]>;
  filesByApplication: ReadonlyMap<string, readonly FileRecord[]>;
  filesByActivity: ReadonlyMap<string, readonly FileRecord[]>;
  filesByDocument: ReadonlyMap<string, readonly FileRecord[]>;
  libraryFiles: readonly FileRecord[];
}

const cache = new WeakMap<Store, StoreIndexes>();

function pushTo<K, V>(map: Map<K, V[]>, key: K, item: V) {
  const bucket = map.get(key);
  if (bucket) bucket.push(item);
  else map.set(key, [item]);
}

export function getStoreIndexes(store: Store): StoreIndexes {
  const hit = cache.get(store);
  if (hit) return hit;

  const applicationsById = new Map<string, Application>();
  for (const app of store.applications) applicationsById.set(app.id, app);

  const documentsById = new Map<string, Doc>();
  const documentsByApplication = new Map<string, Doc[]>();
  for (const doc of store.documents) {
    documentsById.set(doc.id, doc);
    if (doc.applicationId)
      pushTo(documentsByApplication, doc.applicationId, doc);
  }

  const filesByApplication = new Map<string, FileRecord[]>();
  const filesByActivity = new Map<string, FileRecord[]>();
  const filesByDocument = new Map<string, FileRecord[]>();
  const libraryFiles: FileRecord[] = [];
  for (const file of store.files) {
    const appId = fileApplicationId(file);
    if (appId) pushTo(filesByApplication, appId, file);
    const actId = fileActivityId(file);
    if (actId) pushTo(filesByActivity, actId, file);
    const docId = fileDocumentId(file);
    if (docId) pushTo(filesByDocument, docId, file);
    if (isLibraryFile(file)) libraryFiles.push(file);
  }

  const indexes: StoreIndexes = {
    applicationsById,
    documentsById,
    documentsByApplication,
    filesByApplication,
    filesByActivity,
    filesByDocument,
    libraryFiles,
  };
  cache.set(store, indexes);
  return indexes;
}

export function useStoreIndexes(): StoreIndexes {
  return getStoreIndexes(useStore());
}
