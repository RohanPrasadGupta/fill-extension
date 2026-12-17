import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type {
  FileCategory,
  SerializedFile,
  StoredFileMeta,
  StoredFileRecord,
} from '../types/profile';

interface QuickFillDB extends DBSchema {
  files: {
    key: string;
    value: StoredFileRecord;
    indexes: { 'by-category': FileCategory };
  };
}

const DB_NAME = 'quickfill-files-db';
const DB_VERSION = 1;
export const MAX_FILE_SIZE_BYTES = 15 * 1024 * 1024; // 15 MB

let dbPromise: Promise<IDBPDatabase<QuickFillDB>> | null = null;

function getDb(): Promise<IDBPDatabase<QuickFillDB>> {
  if (!dbPromise) {
    dbPromise = openDB<QuickFillDB>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        const store = db.createObjectStore('files', { keyPath: 'id' });
        store.createIndex('by-category', 'category');
      },
    });
  }
  return dbPromise;
}

export async function saveFile(
  file: File,
  category: FileCategory,
): Promise<StoredFileMeta> {
  if (file.size > MAX_FILE_SIZE_BYTES) {
    throw new Error(
      `File "${file.name}" exceeds the ${Math.round(MAX_FILE_SIZE_BYTES / (1024 * 1024))} MB limit.`,
    );
  }

  const db = await getDb();
  const record: StoredFileRecord = {
    id: crypto.randomUUID(),
    name: file.name,
    mimeType: file.type || 'application/octet-stream',
    size: file.size,
    category,
    blob: file,
    updatedAt: Date.now(),
  };

  await db.put('files', record);
  const { blob: _blob, ...meta } = record;
  return meta;
}

export async function listFiles(): Promise<StoredFileMeta[]> {
  const db = await getDb();
  const all = await db.getAll('files');
  return all
    .map(({ blob: _blob, ...meta }) => meta)
    .sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function getFileRecord(
  id: string,
): Promise<StoredFileRecord | undefined> {
  const db = await getDb();
  return db.get('files', id);
}

export async function deleteFile(id: string): Promise<void> {
  const db = await getDb();
  await db.delete('files', id);
}

export async function blobToBase64(blob: Blob): Promise<string> {
  const buffer = await blob.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

export function base64ToFile(serialized: SerializedFile): File {
  const binary = atob(serialized.base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new File([bytes], serialized.name, { type: serialized.mimeType });
}

export async function getSerializedFile(
  id: string | null,
): Promise<SerializedFile | null> {
  if (!id) return null;
  const record = await getFileRecord(id);
  if (!record) return null;
  const base64 = await blobToBase64(record.blob);
  return {
    id: record.id,
    name: record.name,
    mimeType: record.mimeType,
    category: record.category,
    base64,
  };
}
