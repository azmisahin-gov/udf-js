import { describe, expect, it } from "vitest";
import { writeZipContainer } from "@udf-js/container";
import { extractUdfPagePreview, readUdf } from "./index.js";

describe("extractUdfPagePreview", () => {
  it("keeps page sections, raw page metadata, text styles, tables and page breaks", () => {
    const pool = [
      "T.C.\n",
      "Sayı: 123\n",
      "Konu: Deneme\n",
      "Açıklama metni\n",
      "Liste A\n",
      "Liste B\n",
      "Hücre A\n",
      "Hücre B\n",
      "Alt bilgi\n"
    ].join("");
    const range = (value: string, attrs = "") =>
      '<content startOffset="' + pool.indexOf(value) + '" length="' + value.length + '"' + attrs + "/>";

    const xml = [
      '<template format_id="1.8">',
      "<content><![CDATA[" + pool + "]]></content>",
      '<properties><pageFormat mediaSizeName="A4" leftMargin="25" paperOrientation="0"/></properties>',
      '<elements resolver="hvl-default">',
      "<header><paragraph>" + range("T.C.\n") + "</paragraph></header>",
      '<paragraph Alignment="2">' + range("Sayı: 123\n", ' bold="true" size="12" foreground="#112233"') + "</paragraph>",
      "<paragraph>" + range("Konu: Deneme\n") + "</paragraph>",
      "<paragraph>" + range("Açıklama metni\n") + "</paragraph>",
      '<paragraph Numbered="true" NumberType="NUMBER_TYPE_ROMAN_BIG_DOT" ListId="case-list" ListLevel="0">' + range("Liste A\n") + "</paragraph>",
      '<paragraph Numbered="true" NumberType="NUMBER_TYPE_ROMAN_BIG_DOT" ListId="case-list" ListLevel="0">' + range("Liste B\n") + "</paragraph>",
      '<table tableName="Künye" columnCount="3" columnSpans="120,180,200" border="borderCell" borderWidth="1.5" borderColor="-16777216" borderSpec="15" borderStyle="borderStyle-solid"><row height="18"><cell colspan="2" align="vcenter" fillColor="16711680"><paragraph>' +
        range("Hücre A\n") + "</paragraph></cell><cell><paragraph>" +
        range("Hücre B\n") + "</paragraph></cell></row></table>",
      "<page-break/>",
      "<paragraph><image width=\"510\" height=\"271\" imageData=\"not-a-verified-png\"/></paragraph>",
      "<footer><paragraph>" + range("Alt bilgi\n") + "</paragraph></footer>",
      '</elements><styles><style name="hvl-default" family="Arial" size="10" foreground="-16777216"/></styles></template>'
    ].join("");

    const result = readUdf(writeZipContainer({ "content.xml": xml }));
    const preview = extractUdfPagePreview(result);

    expect(preview.pages).toHaveLength(2);
    expect(preview.header[0]?.type).toBe("paragraph");
    expect(preview.footer[0]?.type).toBe("paragraph");
    expect(preview.pageFormat.mediaSizeName).toBe("A4");
    expect(preview.pageFormat.paperOrientation).toBe("0");
    expect(preview.defaultMarks).toMatchObject({
      fontFamily: "Arial",
      fontSizePt: 10,
      foreground: "#000000"
    });

    const firstPage = preview.pages[0]!;
    const firstParagraph = firstPage.blocks[0];
    expect(firstParagraph?.type).toBe("paragraph");
    if (firstParagraph?.type === "paragraph") {
      expect(firstParagraph.alignmentCode).toBe("2");
      expect(firstParagraph.alignment).toBe("right");
      expect(firstParagraph.runs[0]).toMatchObject({
        type: "text",
        text: "Sayı: 123\n",
        marks: { bold: true, fontFamily: "Arial", fontSizePt: 12, foreground: "#112233" }
      });
    }

    const listItems = firstPage.blocks.filter((block) => block.type === "paragraph" && block.listMarker);
    expect(listItems.map((block) => block.type === "paragraph" ? block.listMarker : undefined)).toEqual(["I. ", "II. "]);

    const table = firstPage.blocks.find((block) => block.type === "table");
    expect(table?.type).toBe("table");
    if (table?.type === "table") {
      expect(table.rows[0]?.cells).toHaveLength(2);
      expect(table.rows[0]?.heightPt).toBe(18);
      expect(table.columnWidthsPt).toEqual([120, 180, 200]);
      expect(table.rows[0]?.cells[0]).toMatchObject({
        colSpan: 2,
        verticalAlign: "middle",
        backgroundColor: "#ff0000",
        borderTop: "1.5pt solid #000000",
        borderRight: "1.5pt solid #000000",
        borderBottom: "1.5pt solid #000000",
        borderLeft: "1.5pt solid #000000"
      });
    }

    const secondPage = preview.pages[1]!;
    const imageParagraph = secondPage.blocks.find((block) => block.type === "paragraph");
    expect(imageParagraph?.type).toBe("paragraph");
    if (imageParagraph?.type === "paragraph") {
      expect(imageParagraph.runs[0]).toMatchObject({ type: "image", sourceWidth: "510", sourceHeight: "271" });
    }
    expect(preview.warnings.some((warning) => warning.includes("not displayed"))).toBe(true);
    expect(preview.pageGeometry.orientation).toBe("landscape");
    expect(preview.pageGeometry.widthMm).toBe(297);
    expect(preview.pageGeometry.marginsPt.left).toBe(25);
    expect(preview.offsetUnit).toBe("codePoint");
  });

  it("uses Unicode code-point offsets in a page preview", () => {
    const xml = '<template><content><![CDATA[A😀B]]></content><elements>' +
      '<paragraph><content startOffset="2" length="1"/></paragraph>' +
      '</elements></template>';
    const result = readUdf(writeZipContainer({ "content.xml": xml }));
    const preview = extractUdfPagePreview(result);
    const paragraph = preview.pages[0]?.blocks[0];
    expect(preview.offsetUnit).toBe("codePoint");
    expect(paragraph?.type).toBe("paragraph");
    if (paragraph?.type === "paragraph") {
      expect(paragraph.runs[0]).toMatchObject({ type: "text", text: "B" });
    }
    expect(extractUdfPagePreview(result, { offsetUnit: "utf16" }).warnings.some((warning) =>
      warning.includes("UTF-16 offset compatibility")
    )).toBe(true);
  });

  it("maps common bullet styles and resets anonymous numbering", () => {
    const pool = "Bir\nİki\nMadde\nÜç\n";
    const range = (value: string) =>
      '<content startOffset="' + pool.indexOf(value) + '" length="' + value.length + '"/>';
    const xml = '<template><content><![CDATA[' + pool + ']]></content><elements>' +
      '<paragraph Numbered="true" NumberType="NUMBER_TYPE_NUMBER_DOT">' + range("Bir\n") + '</paragraph>' +
      '<paragraph Numbered="true" NumberType="NUMBER_TYPE_NUMBER_DOT">' + range("İki\n") + '</paragraph>' +
      '<paragraph Bulleted="true" BulletType="BULLET_TYPE_DIAMOND">' + range("Madde\n") + '</paragraph>' +
      '<paragraph Numbered="true" NumberType="NUMBER_TYPE_NUMBER_DOT">' + range("Üç\n") + '</paragraph>' +
      '</elements></template>';
    const result = readUdf(writeZipContainer({ "content.xml": xml }));
    const preview = extractUdfPagePreview(result);
    const markers = preview.pages[0]?.blocks
      .filter((block) => block.type === "paragraph")
      .map((block) => block.type === "paragraph" ? block.listMarker : undefined);
    expect(markers).toEqual(["1. ", "2. ", "◆ ", "1. "]);
  });

  it("keeps nested tables inside their parent cell", () => {
    const pool = "Dış\nİç\n";
    const range = (value: string) =>
      '<content startOffset="' + pool.indexOf(value) + '" length="' + value.length + '"/>';
    const xml = '<template><content><![CDATA[' + pool + ']]></content><elements>' +
      '<table><row><cell><paragraph>' + range("Dış\n") + '</paragraph>' +
      '<table><row><cell><paragraph>' + range("İç\n") + '</paragraph></cell></row></table>' +
      '</cell></row></table></elements></template>';
    const result = readUdf(writeZipContainer({ "content.xml": xml }));
    const preview = extractUdfPagePreview(result);
    const outer = preview.pages[0]?.blocks[0];
    expect(outer?.type).toBe("table");
    if (outer?.type === "table") {
      expect(outer.rows[0]?.cells[0]?.blocks.some((block) => block.type === "table")).toBe(true);
    }
  });

  it("uses a blank page model and warning when document elements are missing", () => {
    const result = readUdf(writeZipContainer({
      "content.xml": '<template format_id="1.8"><content><![CDATA[]]></content></template>'
    }));
    const preview = extractUdfPagePreview(result);
    expect(preview.pages).toHaveLength(1);
    expect(preview.pages[0]?.blocks).toEqual([]);
    expect(preview.warnings[0]).toContain("no elements section");
  });

  it("only displays embedded PNG payloads with a recognized signature", () => {
    const pool = "";
    const xml = [
      "<template><content><![CDATA[" + pool + "]]></content><elements>",
      '<image imageData="iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/A94AAAAASUVORK5CYII=" width="1" height="1"/>',
      "</elements></template>"
    ].join("");
    const result = readUdf(writeZipContainer({ "content.xml": xml }));
    const preview = extractUdfPagePreview(result);
    const image = preview.pages[0]?.blocks[0];
    expect(image?.type).toBe("image");
    if (image?.type === "image") expect(image.dataUrl).toContain("data:image/png;base64,");
  });

  it("accepts image payloads with whitespace, a data URI prefix and missing padding", () => {
    const base64 = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/A94AAAAASUVORK5CYII=";
    const withWhitespace = base64.slice(0, 24) + "\n   " + base64.slice(24);
    const withoutPadding = base64.replace(/=+$/u, "");
    const xml = [
      "<template><content><![CDATA[]]></content><elements>",
      '<image imageData="' + withWhitespace + '" width="1" height="1"/>',
      '<image imageData="data:image/png;base64,' + base64 + '" width="1" height="1"/>',
      '<image imageData="' + withoutPadding + '" width="1" height="1"/>',
      "</elements></template>"
    ].join("");
    const result = readUdf(writeZipContainer({ "content.xml": xml }));
    const preview = extractUdfPagePreview(result);
    const blocks = preview.pages[0]?.blocks ?? [];
    expect(blocks).toHaveLength(3);
    for (const block of blocks) {
      expect(block.type).toBe("image");
      if (block.type === "image") expect(block.dataUrl).toContain("data:image/png;base64,");
    }
  });
});
