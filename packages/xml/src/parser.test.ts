import { describe, expect, it } from "vitest";
import { getXmlChild, getXmlText, parseXml, serializeXmlDocument } from "./index.js";

describe("parseXml", () => {
  it("preserves comments, CDATA, attributes, and original source", () => {
    const source = '<?xml version="1.0"?><template a="&amp;"><!--note--><content><![CDATA[A < B & C]]></content></template>';
    const document = parseXml(source);
    const content = getXmlChild(document.root, "content");
    expect(document.root.attributes.a).toBe("&");
    expect(content).toBeDefined();
    expect(getXmlText(content!)).toBe("A < B & C");
    expect(serializeXmlDocument(document)).toBe(source);
  });

  it("decodes numeric character references but does not expand custom entities", () => {
    const parsed = parseXml("<root>&#x41;&#66;</root>");
    expect(getXmlText(parsed.root)).toBe("AB");
    expect(() => parseXml("<root>&custom;</root>")).toThrow(/Unsupported XML entity/u);
  });

  it("rejects DTDs, mismatched tags, and excessive nesting", () => {
    expect(() => parseXml('<!DOCTYPE root [<!ENTITY x "x">]><root/>')).toThrow(/DOCTYPE/u);
    expect(() => parseXml("<root><child></root>")).toThrow(/does not match/u);
    expect(() => parseXml("<root><a><b></b></a></root>", { maxDepth: 2 })).toThrow(/nesting depth/u);
  });

  it("rejects duplicate attributes and malformed XML", () => {
    expect(() => parseXml('<root a="1" a="2"/>')).toThrow(/Duplicate attribute/u);
    expect(() => parseXml("<root>")).toThrow(/Unclosed element/u);
  });
});
