import { describe, expect, it } from "vitest";
import { addParagraph, createDocument } from "@udf-js/core";
import { encodeBase64, encodeUtf8Base64Url } from "./base64.js";
import {
  HANDOFF_MESSAGES,
  buildHandoffUrl,
  createEditorMessage,
  createHandoffDraft,
  createHandoffFile,
  isEditorMessage,
  parseHandoffPayload,
  readHandoffFromLocation,
  sanitizeFileName
} from "./handoff.js";

function modelWithText(text = "Aktarılan belge") {
  const model = createDocument();
  addParagraph(model, text);
  return model;
}

function storage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => { data.set(key, value); },
    removeItem: (key: string) => { data.delete(key); },
    data
  };
}

describe("editor handoff payloads", () => {
  it("accepts raw models, draft envelopes and wrapped models", () => {
    const model = modelWithText();
    const raw = parseHandoffPayload(model);
    expect(raw?.kind).toBe("model");
    expect(raw?.model?.blocks).toHaveLength(1);

    const envelope = parseHandoffPayload(JSON.stringify({
      version: 1,
      fileName: "rapor.udf",
      savedAt: 1,
      model
    }));
    expect(envelope?.fileName).toBe("rapor.udf");
    expect(envelope?.model?.blocks).toHaveLength(1);

    const wrapped = parseHandoffPayload({ fileName: "dava.udf", document: model });
    expect(wrapped?.fileName).toBe("dava.udf");
    expect(wrapped?.model?.blocks).toHaveLength(1);
  });

  it("normalizes older models that omit optional collections", () => {
    const parsed = parseHandoffPayload({
      formatId: "1.8",
      page: {},
      blocks: [{ type: "paragraph", runs: [{ type: "text", text: "Eski taslak" }] }]
    });
    expect(parsed?.model).toBeDefined();
    expect(parsed?.model?.header).toEqual([]);
    expect(parsed?.model?.footer).toEqual([]);
    expect(parsed?.model?.assets).toEqual([]);
    expect(parsed?.model?.page.margins.left).toBeGreaterThan(0);
  });

  it("rejects corrupt or invalid models instead of creating a blank document", () => {
    expect(parseHandoffPayload({})).toBeUndefined();
    expect(parseHandoffPayload({ model: { blocks: [{ type: "image", assetId: "missing" }] } })).toBeUndefined();
    expect(parseHandoffPayload({ model: { blocks: "not an array" } })).toBeUndefined();
    expect(parseHandoffPayload({ blocks: [{ type: "unknown" }] })).toBeUndefined();
    expect(parseHandoffPayload({
      blocks: [
        { type: "paragraph", runs: [{ type: "text", text: "korunmalı" }] },
        { type: "unknown" }
      ]
    })).toBeUndefined();
  });

  it("accepts UDF byte payloads in several encodings", () => {
    const bytes = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 1, 2, 3]);
    expect(parseHandoffPayload({ fileName: "x.udf", data: encodeBase64(bytes) })?.bytes).toEqual(bytes);
    expect(parseHandoffPayload({ fileName: "x.udf", udf: Array.from(bytes) })?.bytes).toEqual(bytes);
    expect(parseHandoffPayload(bytes)?.bytes).toEqual(bytes);
  });

  it("accepts inline JSON in the query string", () => {
    const model = modelWithText("Satır içi aktarım");
    const payload = JSON.stringify({ version: 1, fileName: "inline.udf", savedAt: 1, model });
    const result = readHandoffFromLocation("?import=" + encodeURIComponent(payload), "", storage());
    expect(result.handoff?.kind).toBe("model");
    expect(result.handoff?.fileName).toBe("inline.udf");
    expect(result.handoff?.model?.blocks).toHaveLength(1);
  });

  it("reads a model handoff from localStorage without deleting the key", () => {
    const model = modelWithText();
    const store = storage({ "udf-js:handoff:test": createHandoffDraft(model, "rapor.udf") });
    const result = readHandoffFromLocation("?import=udf-js:handoff:test", "", store);
    expect(result.handoff?.kind).toBe("model");
    expect(result.handoff?.fileName).toBe("rapor.udf");
    expect(result.storageKey).toBe("udf-js:handoff:test");
    expect(store.data.has("udf-js:handoff:test")).toBe(true);
  });

  it("reads a UDF file handoff from localStorage", () => {
    const bytes = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 9]);
    const store = storage({ "udf-js:handoff:file": createHandoffFile(bytes, "belge.udf") });
    const result = readHandoffFromLocation("?importFile=udf-js:handoff:file", "", store);
    expect(result.handoff?.kind).toBe("udf");
    expect(result.handoff?.bytes).toEqual(bytes);
    expect(result.handoff?.fileName).toBe("belge.udf");
  });

  it("reads model and UDF payloads from the fragment", () => {
    const model = modelWithText("Bağlantı belgesi");
    const modelPayload = encodeUtf8Base64Url(JSON.stringify({
      version: 1,
      fileName: "baglanti.udf",
      savedAt: 1,
      model
    }));
    const modelResult = readHandoffFromLocation("", "#udf=" + modelPayload, storage());
    expect(modelResult.handoff?.model?.blocks).toHaveLength(1);
    expect(modelResult.fromHash).toBe(true);

    const bytes = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 7]);
    const filePayload = encodeBase64(bytes).replace(/\+/gu, "-").replace(/\//gu, "_").replace(/=+$/u, "");
    const fileResult = readHandoffFromLocation("", "#udffile=" + filePayload, storage());
    expect(fileResult.handoff?.bytes).toEqual(bytes);
  });

  it("reports missing or corrupt storage payloads without consuming them", () => {
    const missing = readHandoffFromLocation("?import=missing", "", storage());
    expect(missing.handoff).toBeUndefined();
    expect(missing.error).toMatch(/bulunamadı/u);

    const store = storage({ corrupt: "not json" });
    const corrupt = readHandoffFromLocation("?import=corrupt", "", store);
    expect(corrupt.handoff).toBeUndefined();
    expect(corrupt.storageKey).toBeUndefined();
    expect(store.data.has("corrupt")).toBe(true);
  });

  it("builds same-origin and fragment handoff URLs", () => {
    const model = modelWithText();
    const store = storage();
    const storageUrl = buildHandoffUrl("/editor/", {
      model,
      fileName: "rapor.udf",
      storage: store,
      returnUrl: "https://akis.example/rapor",
      parentOrigin: "https://akis.example",
      embed: true,
      sendOnSave: true,
      source: "akis"
    });
    expect(storageUrl).toContain("?import=");
    expect(storageUrl).toContain("returnUrl=");
    expect(storageUrl).toContain("embed=1");
    expect(storageUrl).toContain("sendOnSave=1");
    expect(storageUrl).toContain("source=akis");

    const search = storageUrl.slice(storageUrl.indexOf("?"));
    const parsed = readHandoffFromLocation(search, "", store);
    expect(parsed.handoff?.model?.blocks).toHaveLength(1);
    expect(parsed.options.embed).toBe(true);

    const hashUrl = buildHandoffUrl("/editor/", { model, fileName: "rapor.udf" });
    expect(hashUrl).toContain("#udf=");
    const hash = hashUrl.slice(hashUrl.indexOf("#"));
    const hashParsed = readHandoffFromLocation("", hash, storage());
    expect(hashParsed.handoff?.model?.blocks).toHaveLength(1);
  });

  it("builds a UDF file URL and sanitizes names", () => {
    const bytes = new Uint8Array([0x50, 0x4b, 0x03, 0x04]);
    const store = storage();
    const url = buildHandoffUrl("/editor/", { bytes, fileName: "rapor.udf", storage: store });
    expect(url).toContain("importFile=");
    expect(sanitizeFileName("../../etc/passwd")).toBe("..-..-etc-passwd");
    expect(sanitizeFileName("   ")).toBe("belge.udf");
  });

  it("creates versioned editor messages", () => {
    const message = createEditorMessage(HANDOFF_MESSAGES.ready, { version: "0.4.0" });
    expect(isEditorMessage(message)).toBe(true);
    expect(message.protocol).toBe("udf-js");
    expect(isEditorMessage({ type: "udf-js:ready" })).toBe(false);
    expect(isEditorMessage({ protocol: "other", type: "udf-js:ready" })).toBe(false);
  });
});
