import { strToU8, unzipSync, zipSync } from "fflate";

export type ContainerEntries = Record<string, Uint8Array>;

export interface ReadContainerOptions {
  maxCompressedBytes?: number;
  maxUncompressedBytes?: number;
  maxEntries?: number;
}

interface ZipEntryMeta {
  path: string;
  compressedSize: number;
  uncompressedSize: number;
  localHeaderOffset: number;
}

function isSafeArchiveEntryPath(path: string): boolean {
  if (!path || path === "__proto__" || path.startsWith("/") || path.includes("\\") || path.includes("\0") || /^[a-z]:/iu.test(path)) {
    return false;
  }
  const parts = path.split("/");
  if (parts.slice(0, -1).some((part) => part.length === 0)) return false;
  return parts.every((part) => part !== "." && part !== "..");
}

/**
 * Reads the ZIP central directory before inflation. This catches ZIP64,
 * duplicate names, traversal paths, unsupported compression, and declared
 * expansion sizes before unzipSync allocates entry payloads.
 */
function inspectZipDirectory(
  input: Uint8Array,
  maxUncompressedBytes: number,
  maxEntries: number
): ZipEntryMeta[] {
  if (input.byteLength < 22) throw new Error("Input is not a valid ZIP archive.");

  const view = new DataView(input.buffer, input.byteOffset, input.byteLength);
  const minOffset = Math.max(0, input.byteLength - 22 - 65_535);
  let endOffset = -1;

  for (let offset = input.byteLength - 22; offset >= minOffset; offset -= 1) {
    if (view.getUint32(offset, true) !== 0x06054b50) continue;
    const commentLength = view.getUint16(offset + 20, true);
    if (offset + 22 + commentLength === input.byteLength) {
      endOffset = offset;
      break;
    }
  }
  if (endOffset < 0) throw new Error("ZIP end-of-central-directory record was not found.");

  const diskNumber = view.getUint16(endOffset + 4, true);
  const centralDisk = view.getUint16(endOffset + 6, true);
  const entriesOnDisk = view.getUint16(endOffset + 8, true);
  const totalEntries = view.getUint16(endOffset + 10, true);
  const centralSize = view.getUint32(endOffset + 12, true);
  const centralOffset = view.getUint32(endOffset + 16, true);

  if (diskNumber !== 0 || centralDisk !== 0 || entriesOnDisk !== totalEntries) {
    throw new Error("Multi-disk ZIP archives are not supported.");
  }
  if (totalEntries === 0xffff || centralSize === 0xffffffff || centralOffset === 0xffffffff) {
    throw new Error("ZIP64 archives are not supported by this reader.");
  }
  if (totalEntries > maxEntries) {
    throw new RangeError("ZIP entry count exceeds the " + maxEntries + " entry limit.");
  }
  if (centralOffset + centralSize > endOffset) {
    throw new Error("ZIP central directory is outside the archive bounds.");
  }

  const decoder = new TextDecoder("utf-8", { fatal: true });
  const entries: ZipEntryMeta[] = [];
  const seen = new Set<string>();
  let offset = centralOffset;
  let totalUncompressed = 0;

  for (let index = 0; index < totalEntries; index += 1) {
    if (offset + 46 > centralOffset + centralSize || view.getUint32(offset, true) !== 0x02014b50) {
      throw new Error("Invalid ZIP central directory entry.");
    }

    const flags = view.getUint16(offset + 8, true);
    const method = view.getUint16(offset + 10, true);
    const compressedSize = view.getUint32(offset + 20, true);
    const uncompressedSize = view.getUint32(offset + 24, true);
    const nameLength = view.getUint16(offset + 28, true);
    const extraLength = view.getUint16(offset + 30, true);
    const commentLength = view.getUint16(offset + 32, true);
    const diskStart = view.getUint16(offset + 34, true);
    const localHeaderOffset = view.getUint32(offset + 42, true);
    const entryEnd = offset + 46 + nameLength + extraLength + commentLength;

    if (entryEnd > centralOffset + centralSize) throw new Error("Truncated ZIP central directory entry.");
    if (diskStart !== 0) throw new Error("Multi-disk ZIP entries are not supported.");
    if ((flags & 0x0001) !== 0) throw new Error("Encrypted ZIP entries are not supported.");
    if (method !== 0 && method !== 8) throw new Error("Unsupported ZIP compression method: " + method + ".");
    if (compressedSize === 0xffffffff || uncompressedSize === 0xffffffff || localHeaderOffset === 0xffffffff) {
      throw new Error("ZIP64 entries are not supported by this reader.");
    }

    let path: string;
    try {
      path = decoder.decode(input.subarray(offset + 46, offset + 46 + nameLength));
    } catch (cause) {
      throw new Error("ZIP entry path is not valid UTF-8.", { cause });
    }
    if (!isSafeArchiveEntryPath(path)) throw new Error("Unsafe archive entry path: " + path);
    if (seen.has(path)) throw new Error("Duplicate ZIP entry path: " + path);
    seen.add(path);

    if (localHeaderOffset + 30 > input.byteLength || view.getUint32(localHeaderOffset, true) !== 0x04034b50) {
      throw new Error("Invalid local ZIP header for entry: " + path);
    }
    const localNameLength = view.getUint16(localHeaderOffset + 26, true);
    const localExtraLength = view.getUint16(localHeaderOffset + 28, true);
    const dataOffset = localHeaderOffset + 30 + localNameLength + localExtraLength;
    if (dataOffset + compressedSize > input.byteLength) throw new Error("ZIP entry data is outside archive bounds: " + path);

    totalUncompressed += uncompressedSize;
    if (totalUncompressed > maxUncompressedBytes) {
      throw new RangeError(
        "Uncompressed container exceeds the " + Math.round(maxUncompressedBytes / (1024 * 1024)) + " MB limit."
      );
    }

    entries.push({ path, compressedSize, uncompressedSize, localHeaderOffset });
    offset = entryEnd;
  }

  if (offset !== centralOffset + centralSize) throw new Error("ZIP central directory size does not match its entries.");
  return entries;
}

export function readZipContainer(
  input: Uint8Array,
  options: ReadContainerOptions = {}
): ContainerEntries {
  // Real UDF reports can embed many scanned pages. Keep a bounded but practical
  // cap instead of rejecting ordinary 25–100 MB files.
  const maxCompressedBytes = options.maxCompressedBytes ?? 200 * 1024 * 1024;
  const maxUncompressedBytes = options.maxUncompressedBytes ?? 500 * 1024 * 1024;
  const maxEntries = options.maxEntries ?? 20_000;

  if (input.byteLength > maxCompressedBytes) {
    throw new RangeError(
      "Compressed container exceeds the " + Math.round(maxCompressedBytes / (1024 * 1024)) + " MB limit."
    );
  }

  const declaredEntries = inspectZipDirectory(input, maxUncompressedBytes, maxEntries);
  let extracted: Record<string, Uint8Array>;
  try {
    extracted = unzipSync(input);
  } catch (cause) {
    throw new Error("Unable to read ZIP container.", { cause });
  }

  const entryNames = Object.keys(extracted);
  if (entryNames.length !== declaredEntries.length) {
    throw new Error("ZIP contains duplicate or unsupported archive entries.");
  }

  const entries = Object.create(null) as ContainerEntries;
  let totalBytes = 0;
  for (const path of entryNames) {
    if (!isSafeArchiveEntryPath(path)) throw new Error("Unsafe archive entry path: " + path);
    const data = extracted[path];
    if (!data) throw new Error("ZIP entry payload is missing: " + path);
    totalBytes += data.byteLength;
    if (totalBytes > maxUncompressedBytes) {
      throw new RangeError("Uncompressed container exceeds the " + maxUncompressedBytes + " byte limit.");
    }
    entries[path] = data;
  }

  return entries;
}

export function writeZipContainer(entries: Record<string, Uint8Array | string>): Uint8Array {
  const normalized = Object.create(null) as Record<string, Uint8Array>;
  for (const [path, value] of Object.entries(entries)) {
    if (!isSafeArchiveEntryPath(path)) throw new Error("Unsafe archive entry path: " + path);
    normalized[path] = typeof value === "string" ? strToU8(value) : value;
  }
  return zipSync(normalized, { level: 6 });
}

export function decodeUtf8(data: Uint8Array): string {
  return new TextDecoder("utf-8", { fatal: true }).decode(data);
}
