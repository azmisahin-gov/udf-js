import { describe, expect, it } from "vitest";
import { createDocument } from "@udf-js/core";
import { validateDocumentModel } from "./index.js";

describe("validateDocumentModel", () => {
  it("validates header/footer blocks and nested table dimensions", () => {
    const document = createDocument();
    document.header.push({
      type: "paragraph",
      runs: [{ type: "text", text: "Başlık" }]
    });
    document.footer.push({
      type: "table",
      rows: [{
        cells: [{
          colSpan: 0,
          blocks: [{ type: "image", assetId: "missing" }]
        }]
      }]
    });

    const result = validateDocumentModel(document);
    expect(result.valid).toBe(false);
    expect(result.issues.some((issue) => issue.code === "TABLE_CELL_SPAN_INVALID" && issue.path?.startsWith("footer"))).toBe(true);
    expect(result.issues.some((issue) => issue.code === "IMAGE_ASSET_MISSING" && issue.path?.startsWith("footer"))).toBe(true);
  });

  it("accepts a supported model with page sections and rich table formatting", () => {
    const document = createDocument();
    document.header.push({ type: "paragraph", runs: [{ type: "text", text: "Başlık" }] });
    document.footer.push({ type: "paragraph", runs: [{ type: "text", text: "Alt bilgi" }] });
    document.blocks.push({
      type: "table",
      columnWidths: [100, 150],
      rows: [{ height: 20, cells: [{ colSpan: 2, blocks: [{ type: "paragraph", runs: [{ type: "text", text: "Hücre" }] }] }] }]
    });

    expect(validateDocumentModel(document)).toMatchObject({ valid: true, issues: [] });
  });

  it("rejects malformed tab runs, tab stops and edge border settings", () => {
    const document = createDocument();
    document.blocks.push({
      type: "paragraph",
      runs: [{ type: "tab", text: "not-a-tab" as "\t" }],
      tabStops: [{ position: -1, alignmentCode: 99, leaderCode: 0 }]
    });
    document.blocks.push({
      type: "table",
      rows: [{
        cells: [{
          blocks: [],
          borders: { top: { width: 30, style: "unknown" as unknown as "solid", color: "#000000" } }
        }]
      }]
    });

    const result = validateDocumentModel(document);
    expect(result.valid).toBe(false);
    expect(result.issues.some((issue) => issue.code === "TAB_RUN_INVALID")).toBe(true);
    expect(result.issues.some((issue) => issue.code === "PARAGRAPH_TAB_STOP_INVALID")).toBe(true);
    expect(result.issues.some((issue) => issue.code === "TABLE_CELL_EDGE_BORDER_INVALID")).toBe(true);
  });

});
