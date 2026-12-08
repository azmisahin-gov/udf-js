import { readFileSync } from "node:fs";
import { PDFDocument } from "pdf-lib";
import { describe, expect, it } from "vitest";
import { addPageBreak, addParagraph, createDocument, type TableBlock, type UdfDocument } from "@udf-js/core";
import { hexToRgb, writePdf, type PdfFontSet } from "../src/index.js";

const PNG_1X1 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

function fontFile(name: string): Uint8Array {
  return new Uint8Array(readFileSync(new URL(`../assets/${name}`, import.meta.url)));
}

const fonts: PdfFontSet = {
  serifRegular: fontFile("LiberationSerif-Regular.ttf"),
  serifBold: fontFile("LiberationSerif-Bold.ttf"),
  serifItalic: fontFile("LiberationSerif-Italic.ttf"),
  serifBoldItalic: fontFile("LiberationSerif-BoldItalic.ttf"),
  sansRegular: fontFile("LiberationSans-Regular.ttf"),
  sansBold: fontFile("LiberationSans-Bold.ttf"),
  sansItalic: fontFile("LiberationSans-Italic.ttf"),
  sansBoldItalic: fontFile("LiberationSans-BoldItalic.ttf"),
  fallback: fontFile("Fallback.ttf")
};

function sampleDocument(): UdfDocument {
  const document = createDocument();
  document.header = [
    {
      type: "paragraph",
      runs: [{ type: "text", text: "T.C. ADALET BAKANLIĞI — Şiğdem Işık", marks: { bold: true, fontFamily: "Arial", fontSize: 10 } }]
    }
  ];
  document.headerAttributes = {
    "pageNumber-spec": "BSP32_40",
    "pageNumber-fontFace": "Arial",
    "pageNumber-fontSize": "9",
    "pageNumber-foreStr": "Sayfa ",
    "pageNumber-afterStr": ""
  };
  document.footer = [
    {
      type: "paragraph",
      alignment: "center",
      runs: [{ type: "text", text: "ÖĞRENCİ İŞLERİ DAİRESİ", marks: { fontSize: 8, color: "#555555" } }]
    }
  ];

  addParagraph(document, "BİLİRKİŞİ RAPORU", {
    alignment: "center",
    marks: { bold: true, fontSize: 14, fontFamily: "Times New Roman" },
    spaceAfter: 12
  });
  addParagraph(document, "Şiğdem ışık İstanbul'da çalışıyor. Ğ, Ü, Ş, İ, Ö, Ç karakterleri doğru görünmelidir.", {
    alignment: "justify",
    firstLineIndent: 18
  });
  addParagraph(document, "Kalın ve italik metin", { marks: { bold: true, italic: true, color: "#1e3a8a" } });
  addParagraph(document, "Altı çizili ve üstü çizili", { marks: { underline: true, strikethrough: true } });
  addParagraph(document, "Tutar: 1.250,00 ₺ (fallback glyph)", { alignment: "right" });

  const table: TableBlock = {
    type: "table",
    columnWidths: [150, 150, 150],
    border: { width: 0.5, style: "solid", color: "#4a5568", edges: ["top", "right", "bottom", "left"] },
    rows: [
      {
        cells: [
          { blocks: [{ type: "paragraph", runs: [{ type: "text", text: "Başlık 1", marks: { bold: true } }] }], backgroundColor: "#eef2f7" },
          { blocks: [{ type: "paragraph", runs: [{ type: "text", text: "Başlık 2", marks: { bold: true } }] }] },
          { blocks: [{ type: "paragraph", runs: [{ type: "text", text: "Başlık 3", marks: { bold: true } }] }] }
        ]
      },
      {
        cells: [
          { blocks: [{ type: "paragraph", runs: [{ type: "text", text: "Değer 1" }] }] },
          {
            blocks: [{ type: "paragraph", runs: [{ type: "text", text: "Birleşik hücre" }] }],
            colSpan: 2,
            verticalAlign: "middle"
          }
        ]
      }
    ]
  };
  document.blocks.push(table);
  document.assets = [
    {
      id: "logo",
      mediaType: "image/png",
      data: new Uint8Array(Buffer.from(PNG_1X1, "base64")),
      fileName: "logo.png"
    }
  ];
  document.blocks.push({ type: "image", assetId: "logo", alt: "Logo", width: 40, height: 40 });

  addPageBreak(document);
  addParagraph(document, "İkinci sayfa içeriği: ışık, şiğdem, İstanbul.", { alignment: "right" });
  return document;
}

describe("writePdf", () => {
  it("writes a valid multi-page PDF with Turkish text and assets", async () => {
    const bytes = await writePdf(sampleDocument(), { fonts, title: "Bilirkişi Raporu" });
    expect(bytes.byteLength).toBeGreaterThan(1000);
    expect(new TextDecoder().decode(bytes.slice(0, 5))).toBe("%PDF-");

    const parsed = await PDFDocument.load(bytes);
    expect(parsed.getPageCount()).toBe(2);
    expect(parsed.getTitle()).toBe("Bilirkişi Raporu");
  });

  it("paginates long content and keeps header/footer page numbers", async () => {
    const document = createDocument();
    document.footerAttributes = {
      "pageNumber-spec": "BSP32_40",
      "pageNumber-fontFace": "Arial",
      "pageNumber-fontSize": "9",
      "pageNumber-foreStr": "Sayfa ",
      "pageNumber-afterStr": " / 3"
    };
    for (let index = 0; index < 120; index += 1) {
      addParagraph(document, `Paragraf ${index + 1}: Şiğdem ışık İstanbul'da.`, { spaceAfter: 4 });
    }

    const bytes = await writePdf(document, { fonts });
    const parsed = await PDFDocument.load(bytes);
    expect(parsed.getPageCount()).toBeGreaterThan(1);
  });

  it("honours an explicit page plan", async () => {
    const document = createDocument();
    addParagraph(document, "Birinci blok");
    addParagraph(document, "İkinci blok");
    const bytes = await writePdf(document, {
      fonts,
      pages: [
        { slices: [{ blockIndex: 0 }] },
        { slices: [{ blockIndex: 1 }] }
      ]
    });
    const parsed = await PDFDocument.load(bytes);
    expect(parsed.getPageCount()).toBe(2);
  });

  it("honours paragraph fragment ranges in a page plan", async () => {
    const document = createDocument();
    addParagraph(document, "Uzun metin ".repeat(80));
    const bytes = await writePdf(document, {
      fonts,
      pages: [
        { slices: [{ blockIndex: 0, paragraphRange: { start: 0, end: 120 }, paragraphFirst: true, paragraphLast: false }] },
        { slices: [{ blockIndex: 0, paragraphRange: { start: 120, end: 880 }, paragraphFirst: false, paragraphLast: true }] }
      ]
    });
    const parsed = await PDFDocument.load(bytes);
    expect(parsed.getPageCount()).toBe(2);
  });

  it("supports landscape pages", async () => {
    const document = createDocument({ page: { orientation: "landscape" } });
    addParagraph(document, "Yatay sayfa");
    const parsed = await PDFDocument.load(await writePdf(document, { fonts }));
    const page = parsed.getPage(0);
    expect(page.getWidth()).toBeGreaterThan(page.getHeight());
  });

  it("parses UYAP numeric ARGB colors", () => {
    expect(hexToRgb("-16777216")).toEqual({ red: 0, green: 0, blue: 0, type: "RGB" });
    expect(hexToRgb("#ff0000")).toEqual({ red: 1, green: 0, blue: 0, type: "RGB" });
    expect(hexToRgb("nope")).toBeUndefined();
  });
});
