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

  it("blocks header/footer loss by default and requires explicit opt-in", () => {
    const pool = "Üst bilgi\nGövde\nAlt bilgi\n";
    const range = (value: string) =>
      '<content startOffset="' + Array.from(pool).slice(0, Array.from(pool).join("").indexOf(value)).length +
      '" length="' + Array.from(value).length + '"/>';
    const xml = '<template format_id="1.8"><content><![CDATA[' + pool + "]]></content>" +
      pageFormat + "<elements>" +
      "<header><paragraph>" + range("Üst bilgi\n") + "</paragraph></header>" +
      "<paragraph>" + range("Gövde\n") + "</paragraph>" +
      "<footer><paragraph>" + range("Alt bilgi\n") + "</paragraph></footer>" +
      "</elements></template>";
    const bytes = makeUdf(xml);
    const read = readUdf(bytes);
    const blocked = convertUdfToDocument(read);

    expect(blocked.document).toBeUndefined();
    expect(blocked.requiresLossyApproval).toBe(true);
    expect(blocked.issues.some((issue) => issue.code === "HEADER_FOOTER_NOT_SUPPORTED")).toBe(true);

    const approved = convertUdfToDocument(read, { allowLossy: true });
    expect(approved.document?.blocks).toHaveLength(1);
    expect(approved.document?.blocks[0]).toMatchObject({
      type: "paragraph",
      runs: [{ text: "Gövde\n" }]
    });
    expect(writeOriginalUdf(read)).toEqual(bytes);
  });

  it("reports table formatting that is not represented by the core model", () => {
    const pool = "Hücre\n";
    const xml = '<template format_id="1.8"><content><![CDATA[' + pool + "]]></content>" +
      pageFormat + "<elements><table columnCount=\"1\" columnSpans=\"250\" border=\"borderCell\">" +
      '<row height="20"><cell colspan="1" fillColor="16711680"><paragraph>' +
      '<content startOffset="0" length="6"/></paragraph></cell></row></table></elements></template>';
    const result = convertUdfToDocument(readUdf(makeUdf(xml)));

    expect(result.document).toBeUndefined();
    expect(result.issues.some((issue) => issue.code === "TABLE_COLUMN_WIDTHS_NOT_SUPPORTED")).toBe(true);
    expect(result.issues.some((issue) => issue.code === "TABLE_ROW_FORMAT_NOT_SUPPORTED")).toBe(true);
    expect(result.issues.some((issue) => issue.code === "TABLE_CELL_FORMAT_NOT_SUPPORTED")).toBe(true);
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

  it("blocks conversion when the shared text pool is missing", () => {
    const xml = '<template format_id="1.8">' + pageFormat +
      '<elements><paragraph><content startOffset="0" length="1"/></paragraph></elements></template>';
    const result = convertUdfToDocument(readUdf(makeUdf(xml)));

    expect(result.document).toBeUndefined();
    expect(result.issues.some((issue) => issue.code === "TEXT_POOL_MISSING" && issue.severity === "error")).toBe(true);
  });

  it("reports tab-stop semantics that cannot be represented by the core model", () => {
    const pool = "A\\tB";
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
