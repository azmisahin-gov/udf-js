import { describe, expect, it } from "vitest";
import { writeZipContainer } from "@udf-js/container";
import { extractUdfPlainText, getOriginalContentXml, readUdf, writeOriginalUdf } from "./index.js";

const contentXml = [
  '<?xml version="1.0" encoding="UTF-8"?>',
  '<template format_id="1.8">',
  "  <content><![CDATA[Merhaba & dünya]]></content>",
  '  <elements resolver="hvl-default"><paragraph custom="retained"><content startOffset="0" length="15"/></paragraph></elements>',
  '  <styles><style name="default" size="12"/></styles>',
  "</template>"
].join("\n");

describe("readUdf", () => {
  it("reads UDF XML and retains unknown nodes, attributes, and source", () => {
    const bytes = writeZipContainer({
      "content.xml": contentXml,
      "documentproperties.xml": "<properties><property name='safe'/></properties>"
    });
    const result = readUdf(bytes);
    expect(result.formatId).toBe("1.8");
    expect(result.contentTextPool).toBe("Merhaba & dünya");
    expect(result.entryInfo).toHaveLength(2);
    expect(result.xml.root.children.some((node) => node.type === "element" && node.name === "elements")).toBe(true);
    expect(getOriginalContentXml(result)).toBe(contentXml);
    expect(writeOriginalUdf(result)).toEqual(bytes);
  });

  it("rejects missing content.xml and unexpected root elements", () => {
    expect(() => readUdf(writeZipContainer({ "other.xml": "<root/>" }))).toThrow(/content\.xml/u);
    expect(() => readUdf(writeZipContainer({ "content.xml": "<root/>" }))).toThrow(/template/u);
  });

  it("rejects DTD declarations rather than resolving external resources", () => {
    const xml = '<!DOCTYPE template SYSTEM "https://example.invalid/external.dtd"><template format_id="1.8"/>';
    expect(() => readUdf(writeZipContainer({ "content.xml": xml }))).toThrow(/DOCTYPE/u);
  });
});


describe("extractUdfPlainText", () => {
  it("renders header, paragraphs, table cells and footer as readable text", () => {
    const pool = "T.C.\nBAŞSAVCILIĞI\nKonu: Bilgi\nBirinci paragraf\nİkinci paragraf\nHücre A\nHücre B\nAlt bilgi\n";
    const range = (value: string) =>
      '<content startOffset="' + pool.indexOf(value) + '" length="' + value.length + '"/>';

    const xml = [
      '<template format_id="1.8">',
      '<content><![CDATA[' + pool + ']]></content>',
      '<elements>',
      '<header><paragraph>' + range("T.C.\n") + '</paragraph></header>',
      '<paragraph>' + range("BAŞSAVCILIĞI\n") + '</paragraph>',
      '<paragraph>' + range("Konu: Bilgi\n") + '</paragraph>',
      '<paragraph>' + range("Birinci paragraf\n") + '</paragraph>',
      '<paragraph>' + range("İkinci paragraf\n") + '</paragraph>',
      '<table><row><cell><paragraph>' + range("Hücre A\n") + '</paragraph></cell>',
      '<cell><paragraph>' + range("Hücre B\n") + '</paragraph></cell></row></table>',
      '<footer><paragraph>' + range("Alt bilgi\n") + '</paragraph></footer>',
      '</elements><styles/></template>'
    ].join("");

    const result = readUdf(writeZipContainer({ "content.xml": xml }));
    const plain = extractUdfPlainText(result);
    expect(plain.warnings).toEqual([]);
    expect(plain.text).toBe([
      "Üst bilgi:\nT.C.",
      "BAŞSAVCILIĞI\nKonu: Bilgi\nBirinci paragraf\nİkinci paragraf",
      "Hücre A | Hücre B",
      "Alt bilgi:\nAlt bilgi"
    ].join("\n\n"));
  });

  it("can omit page headers and footers", () => {
    const pool = "Üst\nGövde\nAlt\n";
    const range = (value: string) =>
      '<content startOffset="' + pool.indexOf(value) + '" length="' + value.length + '"/>';
    const xml = '<template><content><![CDATA[' + pool + ']]></content><elements>' +
      '<header><paragraph>' + range("Üst\n") + '</paragraph></header>' +
      '<paragraph>' + range("Gövde\n") + '</paragraph>' +
      '<footer><paragraph>' + range("Alt\n") + '</paragraph></footer>' +
      '</elements></template>';
    const result = readUdf(writeZipContainer({ "content.xml": xml }));
    expect(extractUdfPlainText(result, { includeHeadersAndFooters: false }).text).toBe("Gövde");
  });

  it("uses Unicode code-point offsets for supplementary characters", () => {
    const pool = "A😀B";
    const xml = '<template><content><![CDATA[' + pool + ']]></content><elements>' +
      '<paragraph><content startOffset="2" length="1"/></paragraph>' +
      '</elements></template>';
    const result = readUdf(writeZipContainer({ "content.xml": xml }));
    expect(extractUdfPlainText(result).text).toBe("B");
    expect(extractUdfPlainText(result, { offsetUnit: "utf16" }).warnings.length).toBeGreaterThan(0);
  });

  it("reports ranges outside the text pool instead of crashing", () => {
    const xml = '<template><content><![CDATA[Az]]></content><elements><paragraph>' +
      '<content startOffset="4" length="12"/></paragraph></elements></template>';
    const result = readUdf(writeZipContainer({ "content.xml": xml }));
    const plain = extractUdfPlainText(result);
    expect(plain.text).toBe("");
    expect(plain.warnings.some((warning) => warning.includes("outside the content text pool"))).toBe(true);
  });
});
