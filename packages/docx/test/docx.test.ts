import { describe, expect, it } from "vitest";
import { readZipContainer } from "@udf-js/container";
import { addParagraph, createDocument, type TableBlock } from "@udf-js/core";
import { writeDocx } from "../src/index.js";

const PNG_1X1 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

function text(entries: Record<string, Uint8Array>, path: string): string {
  return new TextDecoder().decode(entries[path]!);
}

describe("writeDocx", () => {
  it("writes a valid DOCX with Turkish text, table, image and page numbers", async () => {
    const document = createDocument();
    document.header = [{
      type: "paragraph",
      alignment: "center",
      runs: [{ type: "text", text: "T.C. ADALET BAKANLIĞI", marks: { bold: true, fontFamily: "Arial", fontSize: 10 } }]
    }];
    document.footer = [{
      type: "paragraph",
      runs: [{ type: "text", text: "Bilirkişi Raporu", marks: { fontSize: 8, color: "#555555" } }]
    }];
    document.footerAttributes = {
      "pageNumber-spec": "BSP32_2088",
      "pageNumber-fontFace": "Arial",
      "pageNumber-fontSize": "9",
      "pageNumber-foreStr": "Sayfa ",
      "pageNumber-seperator": " / "
    };
    addParagraph(document, "Şiğdem ışık İstanbul'da çalışıyor.", {
      alignment: "justify",
      firstLineIndent: 18,
      marks: { fontFamily: "Times New Roman", fontSize: 11 }
    });
    addParagraph(document, "Kalın ve italik", { marks: { bold: true, italic: true, color: "#1e3a8a" } });

    const table: TableBlock = {
      type: "table",
      columnWidths: [100, 200],
      border: { width: 0.5, style: "solid", color: "#4a5568", edges: ["top", "right", "bottom", "left"] },
      rows: [{
        cells: [
          { blocks: [{ type: "paragraph", runs: [{ type: "text", text: "Başlık", marks: { bold: true } }] }], backgroundColor: "#eef2f7" },
          { blocks: [{ type: "paragraph", runs: [{ type: "text", text: "Değer" }] }] }
        ]
      }]
    };
    document.blocks.push(table);
    document.assets = [{
      id: "logo",
      mediaType: "image/png",
      data: new Uint8Array(Buffer.from(PNG_1X1, "base64")),
      fileName: "logo.png"
    }];
    document.blocks.push({ type: "image", assetId: "logo", alt: "Logo", width: 40, height: 40 });

    const bytes = await writeDocx(document, { title: "Bilirkişi Raporu" });
    expect(bytes[0]).toBe(0x50);
    expect(bytes[1]).toBe(0x4b);

    const entries = readZipContainer(bytes);
    const body = text(entries, "word/document.xml");
    expect(body).toContain("Şiğdem");
    expect(body).toContain("<w:tbl>");
    expect(body).toContain("<w:drawing>");
    expect(body).toContain("headerReference");
    expect(body).toContain("footerReference");

    const header = text(entries, "word/header1.xml");
    const footer = text(entries, "word/footer1.xml");
    expect(header).toContain("T.C. ADALET BAKANLIĞI");
    expect(footer).toContain("Bilirkişi Raporu");
    expect(footer).toContain("PAGE");
    expect(footer).toContain("NUMPAGES");
    expect(entries["word/media/image1.png"]).toBeDefined();
  });

  it("maps landscape pages and paragraph spacing", async () => {
    const document = createDocument({ page: { orientation: "landscape" } });
    addParagraph(document, "Yatay sayfa", { lineSpacing: 1.08, spaceAfter: 6 });
    const bytes = await writeDocx(document);
    const entries = readZipContainer(bytes);
    const body = text(entries, "word/document.xml");
    expect(body).toContain('w:orient="landscape"');
    expect(body).toContain('w:line="259"');
  });
});
