import type { UdfDocument } from "@udf-js/core";
import { validateDocumentModel } from "@udf-js/validator";
import {
  decodeBase64,
  decodeUtf8Base64Url,
  encodeBase64,
  encodeUtf8Base64Url
} from "./base64.js";
import { isDocumentLike, normalizeDocumentModel } from "./document.js";
import { serializeDraft } from "./draft.js";

export const HANDOFF_PROTOCOL = "udf-js" as const;
export const HANDOFF_VERSION = 1;

/** Message names shared by the editor and host applications. */
export const HANDOFF_MESSAGES = {
  ready: "udf-js:ready",
  open: "udf-js:open",
  requestDocument: "udf-js:request-document",
  document: "udf-js:document",
  loaded: "udf-js:document-loaded",
  changed: "udf-js:document-changed",
  saved: "udf-js:document-saved",
  exported: "udf-js:document-exported",
  save: "udf-js:save",
  export: "udf-js:export",
  error: "udf-js:error"
} as const;

export type HandoffMessageName = (typeof HANDOFF_MESSAGES)[keyof typeof HANDOFF_MESSAGES];

export interface EditorMessage<T = unknown> {
  protocol: typeof HANDOFF_PROTOCOL;
  version: number;
  type: HandoffMessageName;
  payload?: T;
}

export function createEditorMessage<T>(type: HandoffMessageName, payload?: T): EditorMessage<T> {
  return {
    protocol: HANDOFF_PROTOCOL,
    version: HANDOFF_VERSION,
    type,
    ...(payload !== undefined ? { payload } : {})
  };
}

export function isEditorMessage(value: unknown): value is EditorMessage {
  if (typeof value !== "object" || value === null) return false;
  const record = value as Record<string, unknown>;
  return record.protocol === HANDOFF_PROTOCOL &&
    typeof record.type === "string" &&
    Object.values(HANDOFF_MESSAGES).includes(record.type as HandoffMessageName);
}

export interface HandoffOptions {
  returnUrl?: string;
  parentOrigin?: string;
  embed?: boolean;
  sendOnSave?: boolean;
  source?: string;
}

export interface ParsedHandoff {
  kind: "model" | "udf";
  fileName: string;
  model?: UdfDocument;
  bytes?: Uint8Array;
  options: HandoffOptions;
}

export interface HandoffLocationResult {
  handoff?: ParsedHandoff;
  options: HandoffOptions;
  /** Present when the payload came from localStorage; remove it after use. */
  storageKey?: string;
  /** True when the payload came from the URL fragment. */
  fromHash: boolean;
  error?: string;
}

interface BuildHandoffOptions extends HandoffOptions {
  model?: UdfDocument;
  bytes?: Uint8Array;
  fileName: string;
  storage?: Pick<Storage, "setItem">;
  storageKey?: string;
  preferStorage?: boolean;
}

const MAX_FILE_NAME_LENGTH = 180;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function booleanOption(value: unknown): boolean | undefined {
  if (typeof value === "boolean") return value;
  if (value === "1" || value === "true") return true;
  if (value === "0" || value === "false") return false;
  return undefined;
}

function stringOption(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value : undefined;
}

function optionsFrom(value: unknown): HandoffOptions {
  if (!isRecord(value)) return {};
  const options: HandoffOptions = {};
  const returnUrl = stringOption(value.returnUrl);
  if (returnUrl) options.returnUrl = returnUrl;
  const parentOrigin = stringOption(value.parentOrigin);
  if (parentOrigin) options.parentOrigin = parentOrigin;
  const source = stringOption(value.source);
  if (source) options.source = source;
  const embed = booleanOption(value.embed);
  if (embed !== undefined) options.embed = embed;
  const sendOnSave = booleanOption(value.sendOnSave);
  if (sendOnSave !== undefined) options.sendOnSave = sendOnSave;
  return options;
}

/** Makes a user-supplied name safe for downloads and display. */
export function sanitizeFileName(value: unknown, fallback = "belge.udf"): string {
  const raw = typeof value === "string" ? value : "";
  const cleaned = raw
    .replace(/[\u0000-\u001f\u007f]/gu, "")
    .replace(/[\\/:*?"<>|]/gu, "-")
    .replace(/\s+/gu, " ")
    .trim()
    .slice(0, MAX_FILE_NAME_LENGTH);
  return cleaned || fallback;
}

function fileNameFrom(value: unknown, fallback: string): string {
  return sanitizeFileName(
    isRecord(value)
      ? value.fileName ?? value.filename ?? value.name
      : undefined,
    fallback
  );
}

function bytesFrom(value: unknown): Uint8Array | undefined {
  if (value instanceof Uint8Array) return new Uint8Array(value);
  if (value instanceof ArrayBuffer) return new Uint8Array(value);
  if (Array.isArray(value)) {
    return new Uint8Array(value.map((entry) => (typeof entry === "number" ? entry & 0xff : 0)));
  }
  if (typeof value === "string") {
    const payload = value.replace(/^data:[^,]*,/u, "");
    try {
      return decodeBase64(payload);
    } catch {
      return undefined;
    }
  }
  return undefined;
}

function modelFrom(value: unknown): UdfDocument | undefined {
  const model = normalizeDocumentModel(value);
  return model && validateDocumentModel(model).valid ? model : undefined;
}

function parseFileRecord(record: Record<string, unknown>, fallbackFileName: string): ParsedHandoff | undefined {
  const raw = record.data ?? record.udf ?? record.bytes ?? record.base64 ?? record.file;
  const bytes = bytesFrom(raw);
  if (!bytes || bytes.length === 0) return undefined;
  return {
    kind: "udf",
    fileName: fileNameFrom(record, fallbackFileName),
    bytes,
    options: optionsFrom(record)
  };
}

/**
 * Parses every supported handoff shape: a raw model, a draft envelope, a
 * `{model}` / `{document}` wrapper, a UDF byte payload, or a base64url JSON
 * string. Unknown shapes are rejected instead of producing a blank document.
 */
export function parseHandoffPayload(value: unknown, fallbackFileName = "aktarilan-belge.udf"): ParsedHandoff | undefined {
  if (typeof value === "string") {
    const text = value.trim();
    if (!text) return undefined;
    try {
      return parseHandoffPayload(JSON.parse(text), fallbackFileName);
    } catch {
      try {
        return parseHandoffPayload(decodeUtf8Base64Url(text), fallbackFileName);
      } catch {
        return undefined;
      }
    }
  }

  if (value instanceof Uint8Array || value instanceof ArrayBuffer) {
    const bytes = bytesFrom(value);
    return bytes && bytes.length > 0
      ? { kind: "udf", fileName: sanitizeFileName(fallbackFileName), bytes, options: {} }
      : undefined;
  }

  if (!isRecord(value)) return undefined;

  const options = optionsFrom(value);
  const nested = value.payload ?? value.draft;
  if (nested !== undefined) {
    const parsed = parseHandoffPayload(nested, fallbackFileName);
    if (parsed) return { ...parsed, options: { ...options, ...parsed.options } };
  }

  const modelValue = value.model ?? value.document;
  if (modelValue !== undefined) {
    const model = modelFrom(modelValue);
    if (!model) return undefined;
    return {
      kind: "model",
      fileName: fileNameFrom(value, sanitizeFileName(fallbackFileName).replace(/\.udf$/iu, "") + ".udf"),
      model,
      options
    };
  }

  if (isDocumentLike(value)) {
    const model = modelFrom(value);
    if (!model) return undefined;
    return {
      kind: "model",
      fileName: fileNameFrom(value, sanitizeFileName(fallbackFileName).replace(/\.udf$/iu, "") + ".udf"),
      model,
      options
    };
  }

  const file = parseFileRecord(value, fallbackFileName);
  if (file) return { ...file, options: { ...options, ...file.options } };
  return undefined;
}

function optionsFromParams(params: URLSearchParams): HandoffOptions {
  const options: HandoffOptions = {};
  const returnUrl = params.get("returnUrl");
  if (returnUrl) options.returnUrl = returnUrl;
  const parentOrigin = params.get("parentOrigin");
  if (parentOrigin) options.parentOrigin = parentOrigin;
  const source = params.get("source");
  if (source) options.source = source;
  const embed = booleanOption(params.get("embed"));
  if (embed !== undefined) options.embed = embed;
  const sendOnSave = booleanOption(params.get("sendOnSave"));
  if (sendOnSave !== undefined) options.sendOnSave = sendOnSave;
  return options;
}

/**
 * Reads a handoff from the query string or fragment. The storage key is not
 * removed here; callers remove it only after the document is adopted so a
 * corrupt payload is not silently destroyed.
 */
export function readHandoffFromLocation(
  search: string,
  hash: string,
  storage: Pick<Storage, "getItem">
): HandoffLocationResult {
  const params = new URLSearchParams(search);
  const options = optionsFromParams(params);

  const fileKey = params.get("importFile") ?? params.get("file");
  if (fileKey) {
    const stored = storage.getItem(fileKey);
    const raw = stored ?? (fileKey.trim().startsWith("{") ? fileKey : null);
    if (!raw) return { options, fromHash: false, error: "Aktarılan UDF verisi bulunamadı." };
    const handoff = parseHandoffPayload(raw);
    if (!handoff || handoff.kind !== "udf") {
      return { options, fromHash: false, error: "Aktarılan UDF verisi okunamadı." };
    }
    return {
      handoff: { ...handoff, options: { ...options, ...handoff.options } },
      options,
      ...(stored ? { storageKey: fileKey } : {}),
      fromHash: false
    };
  }

  const modelKey = params.get("import") ?? params.get("model") ?? params.get("handoff");
  if (modelKey) {
    const stored = storage.getItem(modelKey);
    const raw = stored ?? (modelKey.trim().startsWith("{") ? modelKey : null);
    if (!raw) return { options, fromHash: false, error: "Aktarılan belge verisi bulunamadı." };
    const handoff = parseHandoffPayload(raw);
    if (!handoff || handoff.kind !== "model") {
      return { options, fromHash: false, error: "Aktarılan belge verisi okunamadı." };
    }
    return {
      handoff: { ...handoff, options: { ...options, ...handoff.options } },
      options,
      ...(stored ? { storageKey: modelKey } : {}),
      fromHash: false
    };
  }

  const fragment = hash.startsWith("#") ? hash.slice(1) : hash;
  if (fragment) {
    const fragmentParams = new URLSearchParams(fragment);
    const fileValue = fragmentParams.get("udffile") ?? fragmentParams.get("file");
    if (fileValue) {
      try {
        const bytes = decodeBase64(fileValue);
        const handoff = parseHandoffPayload(bytes);
        if (handoff) {
          return { handoff: { ...handoff, options: { ...options, ...handoff.options } }, options, fromHash: true };
        }
      } catch {
        return { options, fromHash: true, error: "Bağlantıdaki UDF verisi okunamadı." };
      }
    }
    const modelValue = fragmentParams.get("udf") ?? fragmentParams.get("model");
    if (modelValue) {
      try {
        const handoff = parseHandoffPayload(decodeUtf8Base64Url(modelValue));
        if (handoff) {
          return { handoff: { ...handoff, options: { ...options, ...handoff.options } }, options, fromHash: true };
        }
      } catch {
        return { options, fromHash: true, error: "Bağlantıdaki belge verisi okunamadı." };
      }
    }
    // A bare fragment may itself be base64url JSON or UDF bytes.
    if (!fragment.includes("=")) {
      try {
        const handoff = parseHandoffPayload(decodeUtf8Base64Url(fragment));
        if (handoff) {
          return { handoff: { ...handoff, options: { ...options, ...handoff.options } }, options, fromHash: true };
        }
      } catch {
        /* not a bare payload */
      }
    }
  }

  return { options, fromHash: false };
}

/** Creates the same JSON envelope the editor autosaves. */
export function createHandoffDraft(model: UdfDocument, fileName: string, savedAt = Date.now()): string {
  return serializeDraft({ version: 1, fileName: sanitizeFileName(fileName), savedAt, model });
}

/** Creates the `?importFile` / `#udffile` payload for generated UDF bytes. */
export function createHandoffFile(bytes: Uint8Array, fileName: string): string {
  return JSON.stringify({
    version: 1,
    fileName: sanitizeFileName(fileName),
    data: encodeBase64(bytes)
  });
}

function handoffStorageKey(): string {
  const random = Math.random().toString(36).slice(2, 10);
  return `udf-js:handoff:${Date.now().toString(36)}-${random}`;
}

/**
 * Builds a URL that opens the editor with a model or UDF payload. Large
 * payloads should use localStorage (`preferStorage`); small cross-origin
 * payloads can use the URL fragment.
 */
export function buildHandoffUrl(baseUrl: string, options: BuildHandoffOptions): string {
  const url = new URL(baseUrl, "http://udf-js.local");
  const storageKey = options.storageKey ?? handoffStorageKey();

  if (options.model) {
    const payload = createHandoffDraft(options.model, options.fileName);
    if (options.storage && (options.preferStorage !== false || payload.length > 6000)) {
      options.storage.setItem(storageKey, payload);
      url.searchParams.set("import", storageKey);
    } else {
      url.hash = "#udf=" + encodeUtf8Base64Url(payload);
    }
  } else if (options.bytes) {
    const payload = createHandoffFile(options.bytes, options.fileName);
    if (options.storage) {
      options.storage.setItem(storageKey, payload);
      url.searchParams.set("importFile", storageKey);
    } else {
      url.hash = "#udffile=" + encodeBase64(options.bytes).replace(/\+/gu, "-").replace(/\//gu, "_").replace(/=+$/u, "");
    }
  } else {
    throw new Error("A handoff needs either a model or UDF bytes.");
  }

  if (options.returnUrl) url.searchParams.set("returnUrl", options.returnUrl);
  if (options.parentOrigin) url.searchParams.set("parentOrigin", options.parentOrigin);
  if (options.embed !== undefined) url.searchParams.set("embed", options.embed ? "1" : "0");
  if (options.sendOnSave !== undefined) url.searchParams.set("sendOnSave", options.sendOnSave ? "1" : "0");
  if (options.source) url.searchParams.set("source", options.source);

  return url.origin === "http://udf-js.local"
    ? url.pathname + url.search + url.hash
    : url.toString();
}
