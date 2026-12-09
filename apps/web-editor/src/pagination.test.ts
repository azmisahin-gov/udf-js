import { describe, expect, it } from "vitest";
import { addParagraph, createDocument, type ParagraphBlock, type TableBlock } from "@udf-js/core";
import { paginateBlocks, pageContentHeight, paragraphTextLength } from "./pagination.js";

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
    expect([...new Set(pages.flat().map((slice) => slice.index))]).toEqual(
      document.blocks.map((_, index) => index)
    );
  });

  it("splits a long paragraph at line boundaries", () => {
    const document = createDocument();
    addParagraph(document, "Uzun metin ".repeat(200));
    const width = contentWidth(document);
    const pages = paginateBlocks(document.blocks, 120, width, document);
    const ranges = pages.flat().flatMap((slice) => slice.paragraphRange ? [slice.paragraphRange] : []);
    expect(ranges.length).toBeGreaterThan(1);
    expect(ranges[0]?.start).toBe(0);
    for (let index = 1; index < ranges.length; index += 1) {
      expect(ranges[index]?.start).toBe(ranges[index - 1]?.end);
    }
    expect(ranges.at(-1)?.end).toBe(paragraphTextLength(document.blocks[0] as ParagraphBlock));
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

  it("splits a long table at row boundaries", () => {
    const document = createDocument();
    const table: TableBlock = {
      type: "table",
      columnWidths: [80, 320],
      rows: Array.from({ length: 40 }, (_, index) => ({
        cells: [
          { blocks: [{ type: "paragraph", runs: [{ type: "text", text: String(index + 1) }] }] },
          { blocks: [{ type: "paragraph", runs: [{ type: "text", text: `Satır ${index + 1}` }] }] }
        ]
      }))
    };
    document.blocks.push(table);
    const width = contentWidth(document);
    const pages = paginateBlocks(document.blocks, 180, width, document);
    const ranges = pages.flat().flatMap((slice) => slice.tableRange ? [slice.tableRange] : []);
    expect(ranges.length).toBeGreaterThan(1);
    expect(ranges[0]?.start).toBe(0);
    for (let index = 1; index < ranges.length; index += 1) {
      expect(ranges[index]?.start).toBe(ranges[index - 1]?.end);
    }
    expect(ranges.at(-1)?.end).toBe(table.rows.length);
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

  it("reserves space for a page number without header/footer blocks", () => {
    const document = createDocument();
    addParagraph(document, "Gövde");
    const width = contentWidth(document);
    const withoutNumber = pageContentHeight(document, width, document.page.height);
    document.footerAttributes = {
      "pageNumber-spec": "BSP32_40",
      "pageNumber-fontSize": "11"
    };
    const withNumber = pageContentHeight(document, width, document.page.height);
    expect(withNumber).toBeLessThan(withoutNumber);
  });
});
