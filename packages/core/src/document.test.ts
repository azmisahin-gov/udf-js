import { describe, expect, it } from "vitest";
import { addPageBreak, addParagraph, createDocument } from "./index.js";

describe("document model", () => {
  it("creates a document with a normalized A4 page model", () => {
    const document = createDocument();
    expect(document.formatId).toBe("1.8");
    expect(document.page.media).toBe("A4");
    expect(document.page.orientation).toBe("portrait");
    expect(document.blocks).toEqual([]);
  });

  it("preserves Turkish Unicode text and paragraph marks", () => {
    const document = createDocument();
    addParagraph(document, "İçerik: ı, İ, ş, ğ, ü, ö, ç", {
      alignment: "center",
      marks: { bold: true }
    });
    expect(document.blocks).toMatchObject([{
      type: "paragraph",
      alignment: "center",
      runs: [{ text: "İçerik: ı, İ, ş, ğ, ü, ö, ç", marks: { bold: true } }]
    }]);
  });

  it("adds an explicit page break", () => {
    const document = createDocument();
    addPageBreak(document);
    expect(document.blocks[0]).toEqual({ type: "pageBreak" });
  });
});
