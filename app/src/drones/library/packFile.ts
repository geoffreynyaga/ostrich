import {
  MANIFEST_FILE,
  manifestSchema,
  type ModelEntry,
  type PackManifest,
} from "./manifest";

/** Why a file cannot be used as a model pack, in words for the person. */
export class PackError extends Error {
  name = "PackError";
}

export interface ModelPack {
  manifest: PackManifest;
  models: Map<string, ModelEntry>;
  read(file: string): Promise<ArrayBuffer>;
}

const NOT_A_PACK = "This file is not an Ostrich model pack.";
const DAMAGED = "This model pack is damaged.";
/** Largest unpacked file allowed, so that a bad pack cannot fill the memory. */
const MAX_BYTES = 32 * 1024 * 1024;
const [LOCAL, ENTRY, END] = [0x04034b50, 0x02014b50, 0x06054b50];
const END_BYTES = 22;
const MAX_COMMENT = 0xffff;
const [STORED, DEFLATED] = [0, 8];

interface Entry {
  method: number;
  packed: number;
  size: number;
  offset: number;
}

async function view(file: Blob, from: number, to: number) {
  return new DataView(await file.slice(from, to).arrayBuffer());
}

/** The table of files at the end of a ZIP archive. */
async function directoryOf(file: Blob) {
  const start = Math.max(0, file.size - END_BYTES - MAX_COMMENT);
  const tail = await view(file, start, file.size);
  let at = tail.byteLength - END_BYTES;
  while (at >= 0 && tail.getUint32(at, true) !== END) at--;
  if (at < 0) throw new PackError(NOT_A_PACK);
  const count = tail.getUint16(at + 10, true);
  const length = tail.getUint32(at + 12, true);
  const offset = tail.getUint32(at + 16, true);
  const table = await view(file, offset, offset + length);
  const entries = new Map<string, Entry>();
  let next = 0;
  for (let i = 0; i < count; i++) {
    if (next + 46 > table.byteLength || table.getUint32(next, true) !== ENTRY)
      throw new PackError(DAMAGED);
    const nameLength = table.getUint16(next + 28, true);
    const name = new TextDecoder().decode(
      new Uint8Array(table.buffer, next + 46, nameLength)
    );
    entries.set(name, {
      method: table.getUint16(next + 10, true),
      packed: table.getUint32(next + 20, true),
      size: table.getUint32(next + 24, true),
      offset: table.getUint32(next + 42, true),
    });
    next +=
      46 +
      nameLength +
      table.getUint16(next + 30, true) +
      table.getUint16(next + 32, true);
  }
  return entries;
}

/** Unpacks into a buffer of the size the archive states, and no more. */
async function inflate(packed: ArrayBuffer, size: number) {
  const out = new Uint8Array(size);
  const stream = new DecompressionStream("deflate-raw");
  const reader = stream.readable.getReader();
  const writer = stream.writable.getWriter();
  // A fault in the data also reaches the reader, which reports it.
  writer.write(new Uint8Array(packed)).catch(() => {});
  writer.close().catch(() => {});
  let at = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (at + value.length > size) {
      await reader.cancel();
      throw new PackError(DAMAGED);
    }
    out.set(value, at);
    at += value.length;
  }
  if (at !== size) throw new PackError(DAMAGED);
  return out.buffer;
}

async function readEntry(file: Blob, { method, packed, size, offset }: Entry) {
  if (size > MAX_BYTES || packed > MAX_BYTES) throw new PackError(DAMAGED);
  const head = await view(file, offset, offset + 30);
  if (head.byteLength < 30 || head.getUint32(0, true) !== LOCAL)
    throw new PackError(DAMAGED);
  const start =
    offset + 30 + head.getUint16(26, true) + head.getUint16(28, true);
  const data = await file.slice(start, start + packed).arrayBuffer();
  if (method === STORED) return data;
  if (method !== DEFLATED) throw new PackError(DAMAGED);
  try {
    return await inflate(data, size);
  } catch {
    throw new PackError(DAMAGED);
  }
}

/** Reads the list of models. Each model stays packed until it is needed. */
export async function openPack(file: Blob): Promise<ModelPack> {
  const entries = await directoryOf(file);
  const listed = entries.get(MANIFEST_FILE);
  if (!listed) throw new PackError(NOT_A_PACK);
  const text = new TextDecoder().decode(await readEntry(file, listed));
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new PackError(DAMAGED);
  }
  const parsed = manifestSchema.safeParse(raw);
  if (!parsed.success)
    throw new PackError("This model pack was made for another version.");
  const manifest = parsed.data;
  if (manifest.models.some((model) => !entries.has(model.file)))
    throw new PackError(DAMAGED);
  return {
    manifest,
    models: new Map(manifest.models.map((model) => [model.id, model])),
    async read(name) {
      const entry = entries.get(name);
      if (!entry) throw new PackError(DAMAGED);
      return readEntry(file, entry);
    },
  };
}
