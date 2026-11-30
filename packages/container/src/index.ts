import { strToU8, unzipSync, zipSync } from "fflate";

export type ContainerEntries = Record<string, Uint8Array>;

export interface ReadContainerOptions {
  maxCompressedBytes?: number;
  maxUncompressedBytes?: number;
}

export function readZipContainer(
  input: Uint8Array,
  options: ReadContainerOptions = {}
): ContainerEntries {
  const maxCompressedBytes = options.maxCompressedBytes ?? 25 * 1024 * 1024;
  const maxUncompressedBytes = options.maxUncompressedBytes ?? 100 * 1024 * 1024;

  if (input.byteLength > maxCompressedBytes) {
    throw new RangeError(`Compressed container exceeds the ${maxCompressedBytes} byte limit.`);
  }

  let entries: ContainerEntries;
  try {
    entries = unzipSync(input);
  } catch (cause) {
    throw new Error("Unable to read ZIP container.", { cause });
  }

  let totalBytes = 0;
  for (const [path, data] of Object.entries(entries)) {
    if (path.startsWith("/") || path.split("/").includes("..")) {
      throw new Error(`Unsafe archive entry path: ${path}`);
    }
    totalBytes += data.byteLength;
    if (totalBytes > maxUncompressedBytes) {
      throw new RangeError(`Uncompressed container exceeds the ${maxUncompressedBytes} byte limit.`);
    }
  }

  return entries;
}

export function writeZipContainer(entries: Record<string, Uint8Array | string>): Uint8Array {
  const normalized: ContainerEntries = {};
  for (const [path, value] of Object.entries(entries)) {
    if (!path || path.startsWith("/") || path.split("/").includes("..")) {
      throw new Error(`Unsafe archive entry path: ${path}`);
    }
    normalized[path] = typeof value === "string" ? strToU8(value) : value;
  }
  return zipSync(normalized, { level: 6 });
}

export function decodeUtf8(data: Uint8Array): string {
  return new TextDecoder("utf-8", { fatal: true }).decode(data);
}
