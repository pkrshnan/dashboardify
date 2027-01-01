export interface Chunk {
  recording: string;
  clip: number;
  seq: number;
  day: string;
  startTime: string;
  data: Blob;
}

export interface ClipStore {
  put: (chunk: Chunk) => Promise<void>;
  all: () => Promise<Chunk[]>;
  remove: (recording: string, clip?: number) => Promise<void>;
}

const keyOf = (c: Chunk) => `${c.recording}/${String(c.clip).padStart(4, "0")}/${c.seq}`;

const prefixOf = (recording: string, clip?: number) =>
  clip === undefined ? `${recording}/` : `${recording}/${String(clip).padStart(4, "0")}/`;

export function memoryClips(): ClipStore {
  const chunks = new Map<string, Chunk>();
  return {
    put: async (chunk) => {
      chunks.set(keyOf(chunk), chunk);
    },
    all: async () => [...chunks.values()],
    remove: async (recording, clip) => {
      for (const key of chunks.keys()) {
        if (key.startsWith(prefixOf(recording, clip))) {
          chunks.delete(key);
        }
      }
    },
  };
}

export function deviceClips(): ClipStore {
  if (typeof indexedDB === "undefined") {
    return memoryClips();
  }
  let opened: Promise<IDBDatabase> | undefined;
  const database = () => {
    opened ??= done(openRequest());
    return opened;
  };
  const table = async (mode: IDBTransactionMode) =>
    (await database()).transaction("chunks", mode).objectStore("chunks");
  return {
    put: async (chunk) => {
      await done((await table("readwrite")).put(chunk, keyOf(chunk)));
    },
    all: async () => done<Chunk[]>((await table("readonly")).getAll()),
    remove: async (recording, clip) => {
      const prefix = prefixOf(recording, clip);
      const range = IDBKeyRange.bound(prefix, `${prefix}\uffff`);
      await done((await table("readwrite")).delete(range));
    },
  };
}

function openRequest(): IDBOpenDBRequest {
  const request = indexedDB.open("journal", 1);
  request.onupgradeneeded = () => request.result.createObjectStore("chunks");
  return request;
}

function done<T>(request: IDBRequest): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result as T);
    request.onerror = () => reject(request.error);
  });
}
