import { describe, expect, it } from "vitest";
import { addParagraph, createDocument } from "@udf-js/core";
import { paginateBlocks, pageContentHeight } from "./pagination.js";

function contentWidth(document: ReturnType<typeof createDocument>): number {
  return document.page.width - document.page.margins.left - document.page.margins.right;
}

describe("editor pagination", () => {
  it("splits long content at page boundaries", () => {
    const document = createDocument();
    for (let index = 0; index < 12; index += 1) {
      addParagraph(document, `Paragraf ${index}: ${"Şiğdem ışık İstanbul'da çalışıyor. ".repeat(12)}`);
    }
    const width = contentWidth(document);
    const height = pageContentHeight(document, width, document.page.height);
    const pages = paginateBlocks(document.blocks, height, width, document);
    expect(pages.length).toBeGreaterThan(1);
    expect(pages.flat().map((slice) => slice.index)).toEqual(
      document.blocks.map((_, index) => index)
    );
  });

  it("starts a new page at an explicit page break", () => {
    const document = createDocument();
    addParagraph(document, "Birinci");
    document.blocks.push({ type: "pageBreak" });
    addParagraph(document, "İkinci");
    const width = contentWidth(document);
    const height = pageContentHeight(document, width, document.page.height);
    const pages = paginateBlocks(document.blocks, height, width, document);
    expect(pages).toHaveLength(2);
    expect(pages[1]?.map((slice) => slice.index)).toEqual([2]);
  });

  it("reserves space for header and footer blocks", () => {
    const document = createDocument();
    addParagraph(document, "Gövde");
    const width = contentWidth(document);
    const withoutSections = pageContentHeight(document, width, document.page.height);
    document.header.push({ type: "paragraph", runs: [{ type: "text", text: "Üst bilgi" }] });
    document.footer.push({ type: "paragraph", runs: [{ type: "text", text: "Alt bilgi" }] });
    const withSections = pageContentHeight(document, width, document.page.height);
    expect(withSections).toBeLessThan(withoutSections);
  });
});
