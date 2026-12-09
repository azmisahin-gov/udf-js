import type { DocumentAsset, UdfDocument } from "@udf-js/core";
import { validateDocumentModel } from "@udf-js/validator";
import { encodeBase64 } from "./base64.js";
import { normalizeDocumentModel } from "./document.js";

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

  const model = normalizeDocumentModel(parsed.model);
  if (!model) return undefined;
  if (!validateDocumentModel(model).valid) return undefined;

  return {
    version: 1,
    fileName: parsed.fileName,
    savedAt: parsed.savedAt,
    model
  };
}
