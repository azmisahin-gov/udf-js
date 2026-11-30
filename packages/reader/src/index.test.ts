import { describe, expect, it } from "vitest";
import { writeZipContainer } from "@udf-js/container";
import { getOriginalContentXml, readUdf, writeOriginalUdf } from "./index.js";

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
