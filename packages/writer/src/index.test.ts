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
      length: "10",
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
    expect(pageBreak.selfClosing).toBe(false);
    const breakParagraph = getXmlChildren(pageBreak, "paragraph")[0]!;
    expect(getXmlChildren(breakParagraph, "content")[0]!.attributes).toMatchObject({ length: "1" });
  });

  it("matches observed UYAP table cells and cell-image structure", () => {
    const document = createDocument();
    document.assets.push({
      id: "logo",
      mediaType: "image/png",
      data: PNG_SIGNATURE,
      fileName: "logo.png"
    });
    const empty = { blocks: [{ type: "paragraph" as const, runs: [] }] };
    document.blocks.push({
      type: "table",
      columnWidths: [100, 100, 100],
      rows: [
        { cells: [empty, empty, empty] },
        {
          cells: [
            { blocks: [{ type: "image", assetId: "logo", width: 128, height: 128 }] },
            empty,
            empty
          ]
        },
        { cells: [empty, empty, empty] }
      ]
    });

    const { document: xml } = readWrittenXml(serializeUdfXml(document).bytes);
    const pool = getXmlText(getXmlChild(xml.root, "content")!);
    expect(pool).toContain("\u00B8");

    const elements = getXmlChild(xml.root, "elements")!;
    const table = getXmlChild(elements, "table")!;
    const cells = allElements(table, "cell");

    const emptyParagraph = getXmlChildren(cells[0]!, "paragraph")[0]!;
    expect(emptyParagraph.attributes).toMatchObject({
      Alignment: "0",
      LeftIndent: "3.0",
      RightIndent: "1.0"
    });
    const emptyContent = getXmlChildren(emptyParagraph, "content")[0]!;
    expect(emptyContent.attributes).toMatchObject({ length: "2", LeftIndent: "3.0", RightIndent: "1.0" });
    expect(pool.slice(0, 2)).toBe(" \n");

    const imageParagraph = getXmlChildren(cells[3]!, "paragraph")[0]!;
    expect(getXmlChildren(imageParagraph, "space")).toHaveLength(1);
    const image = getXmlChildren(imageParagraph, "image")[0]!;
    expect(image.attributes).toMatchObject({ length: "1", width: "128.0", height: "128.0" });

    expect(getXmlChildren(elements, "paragraph")).toHaveLength(1);
  });


  it("writes headers, footers, paragraph spacing, richer marks and table formatting", () => {
    const document = createDocument({
      page: { headerOffset: 24, footerOffset: 26 }
    });
    document.header.push({
      type: "paragraph",
      alignment: "center",
      runs: [{ type: "text", text: "Üst bilgi", marks: { bold: true, strikethrough: true, background: "#ffff00" } }]
    });
    document.footer.push({
      type: "paragraph",
      alignment: "right",
      runs: [{ type: "text", text: "Alt bilgi", marks: { subscript: true, superscript: false } }]
    });
    document.blocks.push({
      type: "paragraph",
      alignment: "justify",
      leftIndent: 12,
      rightIndent: 8,
      firstLineIndent: -6,
      lineSpacing: 1.2,
      spaceBefore: 4,
      spaceAfter: 5,
      runs: [{ type: "text", text: "Biçimli", marks: { italic: true, superscript: true, background: "#ffeecc" } }]
    });
    document.blocks.push({
      type: "table",
      name: "Biçim tablosu",
      columnWidths: [120, 180],
      rows: [{
        height: 22,
        cells: [{
          colSpan: 2,
          verticalAlign: "middle",
          backgroundColor: "#ff0000",
          border: { width: 1.5, style: "dashed", color: "#000000", edges: ["top", "bottom"] },
          blocks: [{ type: "paragraph", runs: [{ type: "text", text: "Hücre" }] }]
        }]
      }]
    });

    const { document: xml } = readWrittenXml(serializeUdfXml(document).bytes);
    const elements = getXmlChild(xml.root, "elements")!;
    const pageFormat = getXmlChild(getXmlChild(xml.root, "properties")!, "pageFormat")!;
    const header = getXmlChild(elements, "header")!;
    const footer = getXmlChild(elements, "footer")!;
    const paragraph = getXmlChildren(elements, "paragraph")[0]!;
    const table = getXmlChild(elements, "table")!;
    const row = getXmlChild(table, "row")!;
    const cell = getXmlChild(row, "cell")!;
    const range = getXmlChildren(paragraph, "content")[0]!;

    expect(pageFormat.attributes).toMatchObject({ headerFOffset: "24.00", footerFOffset: "26.00" });
    expect(getXmlChildren(header, "paragraph")).toHaveLength(1);
    expect(getXmlChildren(footer, "paragraph")).toHaveLength(1);
    expect(paragraph.attributes).toMatchObject({
      Alignment: "3",
      LeftIndent: "12.00",
      RightIndent: "8.00",
      FirstLineIndent: "-6.00",
      LineSpacing: "0.20",
      SpaceAbove: "4.00",
      SpaceBelow: "5.00"
    });
    expect(range.attributes).toMatchObject({ italic: "true", superscript: "true", background: "-4404" });
    expect(table.attributes).toMatchObject({ tableName: "Biçim tablosu", columnSpans: "120,180" });
    expect(row.attributes.height).toBe("22.00");
    // UYAP cells carry only span attributes; borders come from the table.
    expect(cell.attributes).toMatchObject({ colspan: "2" });
    expect(cell.attributes).not.toHaveProperty("align");
    expect(cell.attributes).not.toHaveProperty("fillColor");
    expect(cell.attributes).not.toHaveProperty("borderWidth");
  });


  it("includes header and footer text in the shared pool before writing ranges", () => {
    const document = createDocument();
    document.header.push({
      type: "paragraph",
      runs: [{ type: "text", text: "ÜST BİLGİ" }]
    });
    document.footer.push({
      type: "paragraph",
      runs: [{ type: "text", text: "ALT BİLGİ" }]
    });
    addParagraph(document, "Gövde metni");
    addParagraph(document, "İkinci paragraf");

    const { document: xml } = readWrittenXml(serializeUdfXml(document).bytes);
    const pool = getXmlText(getXmlChild(xml.root, "content")!);
    const poolLength = Array.from(pool).length;

    expect(pool).toContain("ÜST BİLGİ");
    expect(pool).toContain("Gövde metni");
    expect(pool).toContain("ALT BİLGİ");

    for (const name of ["content", "tab", "image"]) {
      for (const element of allElements(xml.root, name)) {
        if (element.attributes.startOffset === undefined) continue;
        const start = Number(element.attributes.startOffset);
        const length = Number(element.attributes.length);
        expect(Number.isSafeInteger(start) && start >= 0).toBe(true);
        expect(Number.isSafeInteger(length) && length >= 0).toBe(true);
        expect(start + length).toBeLessThanOrEqual(poolLength);
      }
    }
  });

  it("writes explicit tab runs, tab-stop codes and opaque page-number section attributes", () => {
    const document = createDocument();
    document.headerAttributes = {
      "pageNumber-spec": "BSP32_40",
      "pageNumber-fontFace": "Arial",
      "pageNumber-fontSize": "10",
      "pageNumber-foreStr": "Sayfa & "
    };
    document.blocks.push({
      type: "paragraph",
      tabStops: [
        { position: 36, alignmentCode: 0, leaderCode: 0 },
        { position: 72, alignmentCode: 2, leaderCode: 1 }
      ],
      runs: [
        { type: "text", text: "Adı" },
        { type: "tab", text: "\t" },
        { type: "text", text: "Numara" }
      ]
    });

    const { xml, document: parsed } = readWrittenXml(serializeUdfXml(document).bytes);
    const elements = getXmlChild(parsed.root, "elements")!;
    const header = getXmlChild(elements, "header")!;
    const paragraph = getXmlChild(elements, "paragraph")!;
    const tab = getXmlChild(paragraph, "tab")!;

    expect(header.attributes).toMatchObject({
      "pageNumber-spec": "BSP32_40",
      "pageNumber-fontFace": "Arial",
      "pageNumber-fontSize": "10",
      "pageNumber-foreStr": "Sayfa & "
    });
    expect(xml).toContain('pageNumber-foreStr="Sayfa &amp; "');
    expect(paragraph.attributes.TabSet).toBe("36.00:0:0,72.00:2:1");
    expect(tab.attributes).toMatchObject({ startOffset: "3", length: "1" });
    expect(getXmlText(getXmlChild(parsed.root, "content")!)).toBe("Adı\tNumara\n");
  });

  it("writes table border width, color, edge mask and style", () => {
    const document = createDocument();
    document.blocks.push({
      type: "table",
      border: { width: 1.5, style: "solid", color: "#000000", edges: ["top", "bottom"] },
      rows: [{
        cells: [{ blocks: [{ type: "paragraph", runs: [{ type: "text", text: "Hücre" }] }] }]
      }]
    });

    const { document: xml } = readWrittenXml(serializeUdfXml(document).bytes);
    const table = allElements(xml.root, "table")[0]!;
    expect(table.attributes).toMatchObject({
      border: "borderCell",
      borderWidth: "1.50",
      borderColor: "-16777216",
      borderSpec: "5",
      borderStyle: "borderStyle-solid"
    });
  });

  it("writes borderNone for borderless layout tables", () => {
    const document = createDocument();
    document.blocks.push({
      type: "table",
      border: { width: 0, style: "none", edges: [] },
      rows: [{
        cells: [{ blocks: [{ type: "paragraph", runs: [{ type: "text", text: "İmza" }] }] }]
      }]
    });

    const { document: xml } = readWrittenXml(serializeUdfXml(document).bytes);
    const table = allElements(xml.root, "table")[0]!;
    expect(table.attributes.border).toBe("borderNone");
  });

  it("includes the paragraph terminator in table-cell content ranges", () => {
    const document = createDocument();
    document.blocks.push({
      type: "table",
      rows: [{
        cells: [{
          blocks: [{ type: "paragraph", runs: [{ type: "text", text: "Hücre" }] }]
        }]
      }]
    });

    const { document: xml } = readWrittenXml(serializeUdfXml(document).bytes);
    const cell = allElements(xml.root, "cell")[0]!;
    const paragraph = getXmlChildren(cell, "paragraph")[0]!;
    const content = getXmlChildren(paragraph, "content")[0]!;
    expect(content.attributes.length).toBe("6");
    // The trailing editable paragraph after a table owns the second newline.
    expect(getXmlText(getXmlChild(xml.root, "content")!)).toBe("Hücre\n\n");
  });

  it("omits cell-level border styling because UYAP takes borders from the table", () => {
    const document = createDocument();
    document.blocks.push({
      type: "table",
      rows: [{
        cells: [{
          blocks: [{ type: "paragraph", runs: [{ type: "text", text: "Hücre" }] }],
          borders: {
            top: { width: 1, style: "solid", color: "#000000" },
            bottom: { width: 2, style: "dashed", color: "#ff0000" }
          }
        }]
      }]
    });

    const { document: xml } = readWrittenXml(serializeUdfXml(document).bytes);
    const table = allElements(xml.root, "table")[0]!;
    const cell = allElements(table, "cell")[0]!;
    expect(table.attributes.border).toBe("borderCell");
    expect(cell.attributes).not.toHaveProperty("borderWidth");
    expect(cell.attributes).not.toHaveProperty("borderSpec");
    expect(cell.attributes).not.toHaveProperty("borderStyle");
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
    expect(range.attributes).toMatchObject({ startOffset: "0", length: "1" });
    expect(getXmlText(getXmlChild(xml.root, "content")!)).toBe("\n");
  });

  it("writes UYAP bulleted and numbered list attributes", () => {
    const document = createDocument();
    document.blocks.push({
      type: "paragraph",
      bulleted: true,
      bulletType: "BULLET_TYPE_ELLIPSE",
      listLevel: 1,
      listId: 1,
      leftIndent: 25,
      runs: [{ type: "text", text: "Madde" }]
    });
    document.blocks.push({
      type: "paragraph",
      numbered: true,
      numberType: "NUMBER_TYPE_NUMBER_DOT",
      listLevel: 1,
      listId: 2,
      leftIndent: 25,
      runs: [{ type: "text", text: "Adım" }]
    });

    const { document: xml } = readWrittenXml(serializeUdfXml(document).bytes);
    const elements = getXmlChild(xml.root, "elements")!;
    const paragraphs = getXmlChildren(elements, "paragraph");

    expect(paragraphs[0]!.attributes).toMatchObject({
      Bulleted: "true",
      BulletType: "BULLET_TYPE_ELLIPSE",
      ListLevel: "1",
      ListId: "1",
      LeftIndent: "25.00"
    });
    expect(paragraphs[1]!.attributes).toMatchObject({
      Numbered: "true",
      NumberType: "NUMBER_TYPE_NUMBER_DOT",
      ListLevel: "1",
      ListId: "2"
    });
  });

  it("writes style descriptions and FONT_ATTRIBUTE_KEY", () => {
    const document = createDocument();
    document.styles.push({
      name: "default",
      fontFamily: "Dialog",
      fontSize: 12,
      color: "#333333",
      description: "Geçerli",
      fontAttributeKey: "javax.swing.plaf.FontUIResource[family=Dialog,name=Dialog,style=plain,size=12]"
    });
    document.styles.push({
      name: "hvl-default",
      fontFamily: "Times New Roman",
      fontSize: 12,
      description: "Gövde"
    });

    const { document: xml } = readWrittenXml(serializeUdfXml(document).bytes);
    const styles = allElements(xml.root, "style");
    const defaultStyle = styles.find((style) => style.attributes.name === "default")!;
    const bodyStyle = styles.find((style) => style.attributes.name === "hvl-default")!;

    expect(defaultStyle.attributes).toMatchObject({
      description: "Geçerli",
      FONT_ATTRIBUTE_KEY: "javax.swing.plaf.FontUIResource[family=Dialog,name=Dialog,style=plain,size=12]"
    });
    expect(bodyStyle.attributes.description).toBe("Gövde");
  });

  it("copies extra archive entries verbatim but never overrides content.xml", () => {
    const document = createDocument();
    addParagraph(document, "Arşiv");
    const properties = new TextEncoder().encode("<properties><property name='safe'/></properties>");

    const entries = readZipContainer(serializeUdfXml(document, {
      extraEntries: {
        "documentproperties.xml": properties,
        "content.xml": new TextEncoder().encode("<not-used/>")
      }
    }).bytes);

    expect(new TextDecoder().decode(entries["documentproperties.xml"]!)).toBe(
      "<properties><property name='safe'/></properties>"
    );
    expect(new TextDecoder().decode(entries["content.xml"]!)).toContain("<template format_id=\"1.8\"");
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

  it("writes page background image attributes", () => {
    const document = createDocument();
    document.assets.push({ id: "bg", mediaType: "image/png", data: PNG_SIGNATURE });
    document.background = { assetId: "bg", leftMargin: 5, topMargin: 6, rightMargin: 7, bottomMargin: 8 };
    addParagraph(document, "Metin");

    const { contentXml } = serializeUdfXml(document);
    expect(contentXml).toContain('<bgImage bgImageData="');
    expect(contentXml).toContain('bgImageLeftMargin="5.00"');
    expect(contentXml).toContain('bgImageUpMargin="6.00"');
    expect(contentXml).toContain('bgImageRigtMargin="7.00"');
    expect(contentXml).toContain('bgImageBottomMargin="8.00"');
  });

  it("rejects XML-forbidden control characters rather than emitting malformed XML", () => {
    const document = createDocument();
    addParagraph(document, "Geçersiz\u0001karakter");
    expect(() => serializeUdfXml(document)).toThrow(/XML 1\.0/u);
  });
});
