/** Keeps one imported model pack on this device, apart from the studies. */
export interface PackStore {
  get(): Promise<Blob | null>;
  save(pack: Blob): Promise<void>;
  remove(): Promise<void>;
}

const DATABASE = "ostrich-models";
const PACKS = "packs";
const CURRENT = "current";

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE, 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore(PACKS);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

/** Runs one request and resolves once its transaction has committed. */
async function run<T>(
  mode: IDBTransactionMode,
  ask: (packs: IDBObjectStore) => IDBRequest<T>
): Promise<T> {
  const database = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const transaction = database.transaction(PACKS, mode);
      const request = ask(transaction.objectStore(PACKS));
      transaction.oncomplete = () => resolve(request.result);
      transaction.onabort = () => reject(transaction.error);
    });
  } finally {
    database.close();
  }
}

const indexedDbPackStore: PackStore = {
  async get() {
    if (typeof indexedDB === "undefined") return null;
    return (await run<Blob>("readonly", (packs) => packs.get(CURRENT))) ?? null;
  },
  async save(pack) {
    await run("readwrite", (packs) => packs.put(pack, CURRENT));
  },
  async remove() {
    await run("readwrite", (packs) => packs.delete(CURRENT));
  },
};

let override: PackStore | null = null;

/** Tests supply a store here. `null` restores IndexedDB. */
export function setPackStore(next: PackStore | null): void {
  override = next;
}

export const getPackStore = (): PackStore => override ?? indexedDbPackStore;
