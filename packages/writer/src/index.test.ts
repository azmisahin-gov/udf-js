import { describe, expect, it } from "vitest";
import { createDocument, addPageBreak, addParagraph } from "@udf-js/core";
import { decodeUtf8, readZipContainer } from "@udf-js/container";
import { getXmlChild, getXmlChildren, getXmlText, parseXml } from "@udf-js/xml";
import { serializeUdfXml, writeUdf } from "./index.js";

const PNG_SIGNATURE = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function readWrittenXml(bytes: Uint8Array) {
  const entries = readZipContainer(bytes);
  const xml = decodeUtf8(entries["content.xml"]!);
  return { xml, document: parseXml(xml) };
}

function allElements(element: ReturnType<typeof parseXml>["root"], name: string) {
  const found: Array<ReturnType<typeof parseXml>["root"]> = [];
  const visit = (node: ReturnType<typeof parseXml>["root"]) => {
    if (node.name === name) found.push(node);
    for (const child of getXmlChildren(node)) visit(child);
  };
  visit(element);
  return found;
}

describe("UDF writer", () => {
  it("writes a basic Turkish document with page metadata, alignment, marks and code-point offsets", async () => {
    const document = createDocument({
      page: {
        orientation: "landscape",
        margins: { top: 14, right: 22, bottom: 18, left: 25 }
      }
    });
    addParagraph(document, "Merhaba 😀", {
      alignment: "center",
      marks: { bold: true, italic: true, fontFamily: "Times New Roman", fontSize: 12, color: "#ff0000" }
    });

    const written = serializeUdfXml(document);
    const parsed = readWrittenXml(written.bytes);
    const root = parsed.document.root;
    const pageFormat = getXmlChild(getXmlChild(root, "properties")!, "pageFormat")!;
    const elements = getXmlChild(root, "elements")!;
    const paragraph = getXmlChildren(elements, "paragraph")[0]!;
    const range = getXmlChildren(paragraph, "content")[0]!;

    expect(root.attributes.format_id).toBe("1.8");
    expect(pageFormat.attributes).toMatchObject({
      mediaSizeName: "1",
      paperOrientation: "0",
      leftMargin: "25.00",
      topMargin: "14.00"
    });
    expect(paragraph.attributes.Alignment).toBe("1");
    expect(range.attributes).toMatchObject({
      startOffset: "0",
      length: "9",
      bold: "true",
      italic: "true",
      family: "Times New Roman",
      size: "12.00",
      foreground: "-65536"
    });
    expect(getXmlText(getXmlChild(root, "content")!)).toBe("Merhaba 😀\n");
    expect(written.textPoolCodePoints).toBe(10);
    expect(parsed.xml).toContain("<![CDATA[Merhaba 😀\n]]>");
  });

  it("writes tables, merged cells, nested blocks, page breaks and PNG image assets", async () => {
    const document = createDocument();
    document.assets.push({
      id: "logo",
      mediaType: "image/png",
      data: PNG_SIGNATURE,
      fileName: "logo.png"
    });
    document.blocks.push({
      type: "table",
      rows: [{
        cells: [
          {
            colSpan: 2,
            blocks: [
              { type: "paragraph", runs: [{ type: "text", text: "Üst hücre" }] },
              { type: "image", assetId: "logo", alt: "Logo", width: 48, height: 24 },
              { type: "table", rows: [{ cells: [{ blocks: [{ type: "paragraph", runs: [{ type: "text", text: "İç tablo" }] }] }] }] }
            ]
          },
          { blocks: [{ type: "paragraph", runs: [{ type: "text", text: "Yan hücre" }] }] }
        ]
      }]
    });
    addPageBreak(document);
    addParagraph(document, "Son sayfa");

    const { document: xml } = readWrittenXml(await writeUdf(document));
    const tables = allElements(xml.root, "table");
    const image = allElements(xml.root, "image")[0]!;
    const pageBreak = allElements(xml.root, "page-break")[0]!;
    const firstCell = allElements(tables[0]!, "cell")[0]!;

    expect(tables).toHaveLength(2);
    expect(tables[0]!.attributes.columnCount).toBe("3");
    expect(firstCell.attributes.colspan).toBe("2");
    expect(image.attributes).toMatchObject({
      imageData: "iVBORw0KGgo=",
      length: "1",
      width: "48.0",
      height: "24.0"
    });
    expect(pageBreak.selfClosing).toBe(true);
  });

  it("escapes CDATA terminators without changing text-pool content", async () => {
    const document = createDocument();
    addParagraph(document, "Önemli ]]> metin");

    const { document: xml } = readWrittenXml(await writeUdf(document));
    expect(getXmlText(getXmlChild(xml.root, "content")!)).toBe("Önemli ]]> metin\n");
  });

  it("creates an empty paragraph for a document with no blocks", () => {
    const document = createDocument();
    const result = serializeUdfXml(document);
    const { document: xml } = readWrittenXml(result.bytes);
    const paragraph = allElements(xml.root, "paragraph")[0]!;
    const range = getXmlChildren(paragraph, "content")[0]!;
    expect(range.attributes.length).toBe("1");
    expect(getXmlText(getXmlChild(xml.root, "content")!)).toBe("\u200B\n");
  });

  it("rejects unknown XML extensions unless omission is explicitly requested", () => {
    const document = createDocument();
    document.extensions.push({ xml: '<custom-feature enabled="true"/>' });
    expect(() => serializeUdfXml(document)).toThrow(/cannot safely relocate/u);
    expect(() => serializeUdfXml(document, { preserveUnknownXml: true })).toThrow(/cannot safely relocate/u);
    expect(() => serializeUdfXml(document, { preserveUnknownXml: false })).not.toThrow();
  });

  it("rejects unsupported page sizes, invalid colors, missing assets and mismatched media types", () => {
    const pageDocument = createDocument({ page: { media: "Letter" } });
    expect(() => serializeUdfXml(pageDocument)).toThrow(/Only A4/u);

    const colorDocument = createDocument();
    addParagraph(colorDocument, "Renk", { marks: { color: "url(javascript:alert(1))" } });
    expect(() => serializeUdfXml(colorDocument)).toThrow(/Unsupported CSS color/u);

    const missingAsset = createDocument();
    missingAsset.blocks.push({ type: "image", assetId: "missing" });
    expect(() => serializeUdfXml(missingAsset)).toThrow(/missing asset/u);

    const mismatched = createDocument();
    mismatched.assets.push({ id: "asset", mediaType: "image/jpeg", data: PNG_SIGNATURE });
    mismatched.blocks.push({ type: "image", assetId: "asset" });
    expect(() => serializeUdfXml(mismatched)).toThrow(/does not match/u);
  });

  it("rejects XML-forbidden control characters rather than emitting malformed XML", () => {
    const document = createDocument();
    addParagraph(document, "Geçersiz\u0001karakter");
    expect(() => serializeUdfXml(document)).toThrow(/XML 1\.0/u);
  });
});
