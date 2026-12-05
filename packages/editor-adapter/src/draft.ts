import type { DocumentAsset, UdfDocument } from "@udf-js/core";

/** Stable storage key for the browser editor's single autosaved draft. */
export const DRAFT_STORAGE_KEY = "udf-js:draft:v1";
/** Browsers cap localStorage near 5 MB; stay below it so writes do not fail silently. */
export const MAX_DRAFT_BYTES = 4_500_000;

export interface EditorDraft {
  version: 1;
  fileName: string;
  savedAt: number;
  model: UdfDocument;
}

export class DraftTooLargeError extends Error {
  constructor(readonly byteLength: number) {
    super("Taslak çok büyük: " + byteLength + " bayt, en fazla " + MAX_DRAFT_BYTES + " bayt saklanabilir.");
    this.name = "DraftTooLargeError";
  }
}

const BASE64_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

function encodeBase64(bytes: Uint8Array): string {
  let output = "";
  for (let index = 0; index < bytes.length; index += 3) {
    const first = bytes[index]!;
    const hasSecond = index + 1 < bytes.length;
    const hasThird = index + 2 < bytes.length;
    const second = hasSecond ? bytes[index + 1]! : 0;
    const third = hasThird ? bytes[index + 2]! : 0;
    output += BASE64_ALPHABET[first >>> 2]!;
    output += BASE64_ALPHABET[((first & 3) << 4) | (second >>> 4)]!;
    output += hasSecond ? BASE64_ALPHABET[((second & 15) << 2) | (third >>> 6)]! : "=";
    output += hasThird ? BASE64_ALPHABET[third & 63]! : "=";
  }
  return output;
}

function decodeBase64(value: string): Uint8Array {
  const clean = value.replace(/=+$/u, "");
  const output: number[] = [];
  let accumulator = 0;
  let bitCount = 0;

  for (const character of clean) {
    const digit = BASE64_ALPHABET.indexOf(character);
    if (digit < 0) throw new Error("Geçersiz base64 verisi.");
    accumulator = (accumulator << 6) | digit;
    bitCount += 6;
    if (bitCount >= 8) {
      bitCount -= 8;
      output.push((accumulator >>> bitCount) & 0xff);
    }
  }
  return new Uint8Array(output);
}

interface SerializedAsset extends Omit<DocumentAsset, "data"> {
  data: string;
}

interface SerializedModel extends Omit<UdfDocument, "assets"> {
  assets: SerializedAsset[];
}

function toSerializable(model: UdfDocument): SerializedModel {
  return {
    ...model,
    assets: model.assets.map((asset) => ({ ...asset, data: encodeBase64(asset.data) }))
  };
}

function fromSerializable(model: SerializedModel): UdfDocument {
  return {
    ...model,
    assets: model.assets.map((asset) => ({ ...asset, data: decodeBase64(asset.data) }))
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

/** Serializes a draft to JSON. Assets are base64-encoded so they survive storage. */
export function serializeDraft(draft: EditorDraft): string {
  const serialized = JSON.stringify({
    version: 1,
    fileName: draft.fileName,
    savedAt: draft.savedAt,
    model: toSerializable(draft.model)
  });
  if (serialized.length > MAX_DRAFT_BYTES) throw new DraftTooLargeError(serialized.length);
  return serialized;
}

/** Parses a stored draft, returning undefined for absent, foreign or corrupt data. */
export function parseDraft(serialized: string | null | undefined): EditorDraft | undefined {
  if (!serialized) return undefined;

  let parsed: unknown;
  try {
    parsed = JSON.parse(serialized);
  } catch {
    return undefined;
  }
  if (!isRecord(parsed) || parsed.version !== 1) return undefined;
  if (typeof parsed.fileName !== "string" || typeof parsed.savedAt !== "number") return undefined;
  if (!isRecord(parsed.model)) return undefined;

  const model = parsed.model;
  if (!Array.isArray(model.blocks) || !Array.isArray(model.assets) || !isRecord(model.page)) {
    return undefined;
  }

  try {
    return {
      version: 1,
      fileName: parsed.fileName,
      savedAt: parsed.savedAt,
      model: fromSerializable(model as unknown as SerializedModel)
    };
  } catch {
    return undefined;
  }
}
