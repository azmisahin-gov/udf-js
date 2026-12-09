import { describe, expect, it } from "vitest";
import { writeZipContainer } from "@udf-js/container";
import { convertUdfToDocument, readUdf, writeOriginalUdf } from "./index.js";

function makeUdf(xml: string, extraEntries: Record<string, string> = {}): Uint8Array {
  return writeZipContainer({ "content.xml": xml, ...extraEntries });
}

const pageFormat =
  '<properties><pageFormat mediaSizeName="1" paperOrientation="1" ' +
  'topMargin="30" rightMargin="30" bottomMargin="30" leftMargin="30"/></properties>';

describe("convertUdfToDocument", () => {
  it("converts a supported paragraph and active style without requiring lossy approval", () => {
    const pool = "Merhaba\nİkinci satır\n";
    const xml = '<template format_id="1.8"><content><![CDATA[' + pool + "]]></content>" +
      pageFormat +
      '<elements resolver="base"><paragraph Alignment="1"><content startOffset="0" length="8" bold="true"/></paragraph>' +
      '</elements><styles><style name="base" family="Arial" size="12" foreground="-16777216"/></styles></template>';
    const result = convertUdfToDocument(readUdf(makeUdf(xml)));

    expect(result.issues).toEqual([]);
    expect(result.lossless).toBe(false);
    expect(result.requiresLossyApproval).toBe(false);
    expect(result.document?.formatId).toBe("1.8");
    expect(result.document?.page.orientation).toBe("portrait");
    expect(result.document?.blocks).toEqual([{
      type: "paragraph",
      alignment: "center",
      runs: [{ type: "text", text: "Merhaba\n", marks: { bold: true, fontFamily: "Arial", fontSize: 12, color: "#000000" } }]
    }]);
  });

  it("maps header and footer sections without dropping their content", () => {
    const pool = "Üst bilgi\nGövde\nAlt bilgi\n";
    const range = (value: string) =>
      '<content startOffset="' + Array.from(pool).slice(0, Array.from(pool).join("").indexOf(value)).length +
      '" length="' + Array.from(value).length + '"/>';
    const xml = '<template format_id="1.8"><content><![CDATA[' + pool + "]]></content>" +
      '<properties><pageFormat mediaSizeName="1" paperOrientation="1" topMargin="30" rightMargin="30" bottomMargin="30" leftMargin="30" headerFOffset="24" footerFOffset="26"/></properties>' +
      "<elements>" +
      "<header><paragraph>" + range("Üst bilgi\n") + "</paragraph></header>" +
      "<paragraph>" + range("Gövde\n") + "</paragraph>" +
      "<footer><paragraph>" + range("Alt bilgi\n") + "</paragraph></footer>" +
      "</elements></template>";
    const bytes = makeUdf(xml);
    const read = readUdf(bytes);
    const converted = convertUdfToDocument(read);

    expect(converted.document).toBeDefined();
    expect(converted.issues).toEqual([]);
    expect(converted.document?.page.headerOffset).toBe(24);
    expect(converted.document?.page.footerOffset).toBe(26);
    expect(converted.document?.header[0]).toMatchObject({
      type: "paragraph",
      runs: [{ type: "text", text: "Üst bilgi\n" }]
    });
    expect(converted.document?.footer[0]).toMatchObject({
      type: "paragraph",
      runs: [{ type: "text", text: "Alt bilgi\n" }]
    });
    expect(converted.document?.blocks[0]).toMatchObject({
      type: "paragraph",
      runs: [{ type: "text", text: "Gövde\n" }]
    });
    expect(writeOriginalUdf(read)).toEqual(bytes);
  });

  it("maps table column widths, row heights, fills, alignment, spans and borders", () => {
    const pool = "Hücre\n";
    const xml = '<template format_id="1.8"><content><![CDATA[' + pool + "]]></content>" +
      pageFormat + '<elements><table tableName="Detay" columnCount="1" columnSpans="250" border="borderCell" borderWidth="1.5" borderColor="-16777216" borderSpec="15" borderStyle="borderStyle-solid">' +
      '<row height="20"><cell colspan="1" align="vcenter" fillColor="16711680"><paragraph>' +
      '<content startOffset="0" length="6"/></paragraph></cell></row></table></elements></template>';
    const result = convertUdfToDocument(readUdf(makeUdf(xml)));
    const table = result.document?.blocks[0];

    expect(result.issues).toEqual([]);
    expect(table?.type).toBe("table");
    if (table?.type === "table") {
      expect(table.name).toBe("Detay");
      expect(table.columnWidths).toEqual([250]);
      expect(table.border).toEqual({
        width: 1.5,
        style: "solid",
        color: "#000000",
        edges: ["top", "right", "bottom", "left"]
      });
      expect(table.rows[0]?.height).toBe(20);
      expect(table.rows[0]?.cells[0]).toMatchObject({
        colSpan: 1,
        verticalAlign: "middle",
        backgroundColor: "#ff0000",
        borders: {
          top: { width: 1.5, style: "solid", color: "#000000" },
          right: { width: 1.5, style: "solid", color: "#000000" },
          bottom: { width: 1.5, style: "solid", color: "#000000" },
          left: { width: 1.5, style: "solid", color: "#000000" }
        }
      });
    }
  });


  it("maps borderNone layout tables as borderless", () => {
    const pool = "İmza\n";
    const xml = '<template format_id="1.8"><content><![CDATA[' + pool + "]]></content>" +
      pageFormat + '<elements><table tableName="İmza" columnCount="1" columnSpans="250" border="borderNone">' +
      '<row><cell><paragraph><content startOffset="0" length="5"/></paragraph></cell></row></table></elements></template>';
    const result = convertUdfToDocument(readUdf(makeUdf(xml)));
    const table = result.document?.blocks[0];

    expect(result.issues).toEqual([]);
    expect(table?.type).toBe("table");
    if (table?.type === "table") {
      expect(table.border).toEqual({ width: 0, style: "none" });
      expect(table.rows[0]?.cells[0]?.borders).toBeUndefined();
    }
  });

  it("maps paragraph indentation, spacing and extended character marks", () => {
    const pool = "Biçimli\n";
    const xml = '<template format_id="1.8"><content><![CDATA[' + pool + "]]></content>" +
      pageFormat +
      '<elements><paragraph Alignment="3" LeftIndent="12" RightIndent="8" FirstLineIndent="-3" LineSpacing="0.25" SpaceAbove="4" SpaceBelow="6">' +
      '<content startOffset="0" length="8" bold="true" strikethrough="true" subscript="true" superscript="false" background="16776960"/>' +
      "</paragraph></elements></template>";
    const result = convertUdfToDocument(readUdf(makeUdf(xml)));

    expect(result.issues).toEqual([]);
    expect(result.document?.blocks[0]).toMatchObject({
      type: "paragraph",
      alignment: "justify",
      leftIndent: 12,
      rightIndent: 8,
      firstLineIndent: -3,
      lineSpacing: 1.25,
      spaceBefore: 4,
      spaceAfter: 6,
      runs: [{
        type: "text",
        text: "Biçimli\n",
        marks: { bold: true, strikethrough: true, subscript: true, superscript: false, background: "#ffff00" }
      }]
    });
  });


  it("maps UYAP bulleted and numbered list attributes", () => {
    const pool = "Birinci\nİkinci\nAdım\n";
    const xml = '<template format_id="1.8"><content><![CDATA[' + pool + "]]></content>" +
      pageFormat +
      '<elements resolver="base">' +
      '<paragraph Bulleted="true" BulletType="BULLET_TYPE_ELLIPSE" ListLevel="1" ListId="1" LeftIndent="25.0"><content startOffset="0" length="8"/></paragraph>' +
      '<paragraph Bulleted="true" BulletType="BULLET_TYPE_ELLIPSE" ListLevel="1" ListId="1" LeftIndent="25.0"><content startOffset="8" length="7"/></paragraph>' +
      '<paragraph Numbered="true" NumberType="NUMBER_TYPE_NUMBER_DOT" ListLevel="1" ListId="2" LeftIndent="25.0"><content startOffset="15" length="5"/></paragraph>' +
      "</elements><styles><style name=\"base\" family=\"Arial\" size=\"12\"/></styles></template>";
    const converted = convertUdfToDocument(readUdf(makeUdf(xml)));

    expect(converted.document).toBeDefined();
    const blocks = converted.document!.blocks;
    expect(blocks[0]).toMatchObject({
      type: "paragraph",
      bulleted: true,
      bulletType: "BULLET_TYPE_ELLIPSE",
      listLevel: 1,
      listId: 1,
      leftIndent: 25
    });
    expect(blocks[1]).toMatchObject({ type: "paragraph", bulleted: true, listId: 1 });
    expect(blocks[2]).toMatchObject({
      type: "paragraph",
      numbered: true,
      numberType: "NUMBER_TYPE_NUMBER_DOT",
      listLevel: 1,
      listId: 2
    });
  });

  it("preserves additional named styles, descriptions and FONT_ATTRIBUTE_KEY", () => {
    const pool = "Metin\n";
    const xml = '<template format_id="1.8"><content><![CDATA[' + pool + "]]></content>" +
      pageFormat +
      '<elements resolver="body"><paragraph><content startOffset="0" length="5"/></paragraph></elements>' +
      "<styles>" +
      '<style name="default" description="Geçerli" family="Dialog" size="12" foreground="-13421773" ' +
      'FONT_ATTRIBUTE_KEY="javax.swing.plaf.FontUIResource[family=Dialog,name=Dialog,style=plain,size=12]"/>' +
      '<style name="body" family="Times New Roman" size="12" description="Gövde"/>' +
      '<style name="heading" family="Arial" size="14" bold="true" foreground="-16777216" description="Başlık"/>' +
      "</styles></template>";
    const converted = convertUdfToDocument(readUdf(makeUdf(xml)));

    expect(converted.document).toBeDefined();
    const styles = converted.document!.styles;
    expect(styles.find((style) => style.name === "default")?.fontAttributeKey).toContain("FontUIResource");
    expect(styles.find((style) => style.name === "body")?.description).toBe("Gövde");
    expect(styles.find((style) => style.name === "heading")).toMatchObject({
      fontFamily: "Arial",
      fontSize: 14,
      bold: true,
      description: "Başlık"
    });
  });

  it("maps literal tab nodes and raw TabSet codes without guessing their enum meanings", () => {
    const pool = "A\tB\n";
    const xml = '<template format_id="1.8"><content><![CDATA[' + pool + "]]></content>" +
      pageFormat +
      '<elements><paragraph TabSet="36.0:0:0,72.0:2:1">' +
      '<content startOffset="0" length="1"/><tab startOffset="1" length="1"/>' +
      '<content startOffset="2" length="2"/></paragraph></elements></template>';
    const source = readUdf(makeUdf(xml));
    const blocked = convertUdfToDocument(source);
    expect(blocked.document).toBeUndefined();
    expect(blocked.requiresLossyApproval).toBe(true);

    const result = convertUdfToDocument(source, { allowLossy: true });
    const paragraph = result.document?.blocks[0];

    expect(result.document).toBeDefined();
    expect(result.issues.every((issue) => issue.severity === "warning")).toBe(true);
    expect(paragraph?.type).toBe("paragraph");
    if (paragraph?.type === "paragraph") {
      expect(paragraph.tabStops).toEqual([
        { position: 36, alignmentCode: 0, leaderCode: 0 },
        { position: 72, alignmentCode: 2, leaderCode: 1 }
      ]);
      expect(paragraph.runs).toEqual([
        { type: "text", text: "A" },
        { type: "tab", text: "\t" },
        { type: "text", text: "B\n" }
      ]);
    }
  });

  it("retains opaque dynamic page-number attributes without calculating the field", () => {
    const pool = "Metin\n";
    const xml = '<template format_id="1.8"><content><![CDATA[' + pool + "]]></content>" +
      pageFormat + '<elements><paragraph><content startOffset="0" length="5"/></paragraph>' +
      '<footer pageNumber-spec="BSP32_40" pageNumber-fontFace="Arial" pageNumber-fontSize="10" ' +
      'pageNumber-foreStr="Sayfa " pageNumber-afterStr=" / toplam" pageNumber-pageStartNumStr="1"/>' +
      '</elements></template>';
    const source = readUdf(makeUdf(xml));
    const result = convertUdfToDocument(source, { allowLossy: true });

    expect(result.document).toBeDefined();
    expect(result.issues.some((issue) => issue.code === "PREVIEW_WARNING")).toBe(false);
    expect(result.document?.footerAttributes).toMatchObject({
      "pageNumber-spec": "BSP32_40",
      "pageNumber-fontFace": "Arial",
      "pageNumber-fontSize": "10",
      "pageNumber-foreStr": "Sayfa ",
      "pageNumber-afterStr": " / toplam",
      "pageNumber-pageStartNumStr": "1"
    });
  });

  it("decodes supported embedded images into core assets", () => {
    const png = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/A94AAAAASUVORK5CYII=";
    const xml = '<template format_id="1.8"><content><![CDATA[]]></content>' +
      pageFormat + '<elements><paragraph><image imageData="' + png + '" width="16" height="12"/></paragraph></elements></template>';
    const result = convertUdfToDocument(readUdf(makeUdf(xml)));

    expect(result.issues).toEqual([]);
    expect(result.document?.assets).toHaveLength(1);
    expect(result.document?.assets[0]).toMatchObject({
      id: "udf-image-1",
      mediaType: "image/png",
      fileName: "udf-image-1.png"
    });
    expect(result.document?.blocks[0]).toMatchObject({
      type: "image",
      assetId: "udf-image-1",
      width: 16,
      height: 12
    });
  });

  it("maps Hanging into continuation and first-line indents", () => {
    const pool = "Metin\n";
    const xml = '<template format_id="1.8"><content><![CDATA[' + pool + "]]></content>" +
      pageFormat +
      '<elements><paragraph Alignment="3.0" LeftIndent="10" FirstLineIndent="2" Hanging="6">' +
      '<content startOffset="0" length="6"/></paragraph></elements></template>';
    const result = convertUdfToDocument(readUdf(makeUdf(xml)));

    expect(result.issues).toEqual([]);
    expect(result.document?.blocks[0]).toMatchObject({
      type: "paragraph",
      alignment: "justify",
      leftIndent: 16,
      firstLineIndent: -4,
      runs: [{ type: "text", text: "Metin\n" }]
    });
  });

  it("decodes a page background image and its margins", () => {
    const png = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/A94AAAAASUVORK5CYII=";
    const xml = '<template format_id="1.8"><content><![CDATA[\n]]></content>' +
      '<properties><pageFormat mediaSizeName="1" paperOrientation="1" topMargin="30" rightMargin="30" bottomMargin="30" leftMargin="30"/>' +
      '<bgImage bgImageData="' + png + '" bgImageLeftMargin="5" bgImageUpMargin="6" bgImageRigtMargin="7" bgImageBottomMargin="8"/>' +
      '</properties><elements><paragraph><content startOffset="0" length="1"/></paragraph></elements></template>';
    const result = convertUdfToDocument(readUdf(makeUdf(xml)));

    expect(result.issues).toEqual([]);
    expect(result.document?.assets).toHaveLength(1);
    expect(result.document?.background).toEqual({
      assetId: "udf-image-1",
      leftMargin: 5,
      topMargin: 6,
      rightMargin: 7,
      bottomMargin: 8
    });
  });

  it("blocks conversion when the shared text pool is missing", () => {
    const xml = '<template format_id="1.8">' + pageFormat +
      '<elements><paragraph><content startOffset="0" length="1"/></paragraph></elements></template>';
    const result = convertUdfToDocument(readUdf(makeUdf(xml)));

    expect(result.document).toBeUndefined();
    expect(result.issues.some((issue) => issue.code === "TEXT_POOL_MISSING" && issue.severity === "error")).toBe(true);
  });

  it("reports tab-stop semantics that cannot be represented by the core model", () => {
    const pool = "A\tB";
    const xml = '<template format_id="1.8"><content><![CDATA[' + pool + "]]></content>" +
      pageFormat + '<elements><paragraph><content startOffset="0" length="1"/>' +
      '<tab startOffset="1" length="1"/><content startOffset="2" length="1"/></paragraph></elements></template>';
    const result = convertUdfToDocument(readUdf(makeUdf(xml)));

    expect(result.document).toBeUndefined();
    expect(result.issues.some((issue) => issue.code === "TAB_STOP_SEMANTICS_NOT_SUPPORTED")).toBe(true);
  });

  it("reports unknown XML and opaque archive entries rather than dropping them silently", () => {
    const xml = '<template format_id="1.8"><content><![CDATA[X\n]]></content>' +
      pageFormat + "<elements><paragraph><content startOffset=\"0\" length=\"2\"/></paragraph></elements>" +
      "<metadata custom=\"1\"/></template>";
    const result = convertUdfToDocument(readUdf(makeUdf(xml, { "documentproperties.xml": "<properties/>" })));

    expect(result.document).toBeUndefined();
    expect(result.issues.some((issue) => issue.code === "XML_ELEMENT_NOT_SUPPORTED")).toBe(true);
    expect(result.issues.some((issue) => issue.code === "OPAQUE_ARCHIVE_ENTRIES")).toBe(true);
  });
});
