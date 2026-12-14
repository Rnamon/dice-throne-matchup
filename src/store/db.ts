/**
 * Tiny IndexedDB key-value layer. One object store ("kv"), JSON-friendly values, Blobs allowed (artwork).
 * Every call opens the database, so a "reload" is simply another call: nothing is cached in memory here.
 */
const DB_NAME = 'dice-throne-matchup';
const STORE = 'kv';
const VERSION = 1;

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, VERSION);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const t = db.transaction(STORE, mode);
      const r = fn(t.objectStore(STORE));
      t.oncomplete = () => resolve(r.result);
      t.onerror = () => reject(t.error);
      t.onabort = () => reject(t.error);
    });
  } finally {
    db.close();
  }
}

export const idbGet = <T = unknown>(key: string): Promise<T | undefined> => tx<T | undefined>('readonly', (s) => s.get(key) as IDBRequest<T | undefined>);
export const idbSet = (key: string, value: unknown): Promise<unknown> => tx('readwrite', (s) => s.put(value, key));
export const idbDelete = (key: string): Promise<unknown> => tx('readwrite', (s) => s.delete(key));
export const idbKeys = (): Promise<string[]> => tx<IDBValidKey[]>('readonly', (s) => s.getAllKeys()).then((k) => k.map(String));
export async function idbClear(): Promise<void> { await tx('readwrite', (s) => s.clear()); }
