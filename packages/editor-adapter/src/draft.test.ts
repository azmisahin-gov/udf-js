import { describe, expect, it } from "vitest";
import { addParagraph, createDocument } from "@udf-js/core";
import {
  DraftTooLargeError,
  MAX_DRAFT_BYTES,
  parseDraft,
  serializeDraft,
  type EditorDraft
} from "./draft.js";

function sampleDraft(): EditorDraft {
  const model = createDocument();
  addParagraph(model, "Taslak metni", { marks: { bold: true } });
  model.assets.push({
    id: "logo",
    mediaType: "image/png",
    data: new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    fileName: "logo.png"
  });
  return { version: 1, fileName: "taslak.udf", savedAt: 1_700_000_000_000, model };
}

describe("draft serialization", () => {
  it("round-trips the model, marks and binary assets", () => {
    const draft = sampleDraft();
    const restored = parseDraft(serializeDraft(draft));

    expect(restored).toBeDefined();
    expect(restored!.fileName).toBe("taslak.udf");
    expect(restored!.savedAt).toBe(draft.savedAt);
    expect(restored!.model.blocks).toEqual(draft.model.blocks);
    expect(restored!.model.assets).toHaveLength(1);
    expect(Array.from(restored!.model.assets[0]!.data)).toEqual(Array.from(draft.model.assets[0]!.data));
    expect(restored!.model.assets[0]!.mediaType).toBe("image/png");
  });

  it("returns undefined for absent or corrupt drafts", () => {
    expect(parseDraft(null)).toBeUndefined();
    expect(parseDraft("")).toBeUndefined();
    expect(parseDraft("not json")).toBeUndefined();
    expect(parseDraft(JSON.stringify({ version: 2 }))).toBeUndefined();
    expect(parseDraft(JSON.stringify({ version: 1, fileName: "x", savedAt: 1, model: {} }))).toBeUndefined();
  });

  it("rejects drafts larger than the storage budget", () => {
    const draft = sampleDraft();
    draft.model.assets[0]!.data = new Uint8Array(MAX_DRAFT_BYTES);
    expect(() => serializeDraft(draft)).toThrow(DraftTooLargeError);
  });
});
