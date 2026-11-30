import { describe, expect, it } from "vitest";
import { decodeUtf8, readZipContainer, writeZipContainer } from "@udf-js/container";
import { extractUdfPlainText, readUdf } from "./index.js";
import {
  inspectUdfSourcePreservation,
  insertUdfParagraph,
  removeUdfParagraph,
  writeUdfTextPoolEdits,
  writeUdfTextPoolPatches
} from "./source-patch.js";

function makeSource(pool: string, rangeMarkup: string, extra = "") {
  const xml =
    '<template><content><![CDATA[' + pool + ']]></content>' +
    '<elements>' + rangeMarkup + '</elements>' + extra + '</template>';
  return readUdf(writeZipContainer({
    "content.xml": xml,
    "documentproperties.xml": "<properties custom='untouched'/>",
    "vendor/blob.bin": new Uint8Array([0, 1, 2, 127, 128, 255])
  }));
}

function patchedXml(bytes: Uint8Array): string {
  const entries = readZipContainer(bytes);
  return decodeUtf8(entries["content.xml"]!);
}

describe("source-aware text-pool patches and rebasing", () => {
  it("changes equal-length ranges while keeping XML markup and opaque ZIP payloads", () => {
    const xml = [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<template format_id="1.8">',
      '<content><![CDATA[Başlık 😀 son]]></content>',
      '<!-- keep this comment -->',
      '<elements custom="keep"><paragraph vendorFlag="x"><content startOffset="0" length="6"/><content startOffset="6" length="6"/></paragraph></elements>',
      '<vendorExtension mode="keep"><nested value="42"/></vendorExtension>',
      '<styles><style name="default" size="12"/></styles>',
      '</template>'
    ].join("\n");
    const opaquePayload = new Uint8Array([0, 1, 2, 127, 128, 255]);
    const original = writeZipContainer({
      "content.xml": xml,
      "documentproperties.xml": "<properties custom='untouched'/>",
      "vendor/blob.bin": opaquePayload
    });
    const source = readUdf(original);

    const inventory = inspectUdfSourcePreservation(source);
    expect(inventory.canPatchTextPoolSafely).toBe(true);
    expect(inventory.canReindexTextPoolSafely).toBe(true);
    expect(inventory.textRangeCount).toBe(2);
    expect(inventory.opaqueArchiveEntries.map((entry) => entry.path)).toEqual([
      "documentproperties.xml",
      "vendor/blob.bin"
    ]);

    const patched = writeUdfTextPoolPatches(source, [
      { startOffset: 0, length: 6, text: "Bölüm!" },
      { startOffset: 7, length: 1, text: "🌟" }
    ]);
    const entries = readZipContainer(patched);
    const xmlOut = decodeUtf8(entries["content.xml"]!);

    expect(xmlOut).toContain("<!-- keep this comment -->");
    expect(xmlOut).toContain('<elements custom="keep">');
    expect(xmlOut).toContain('vendorFlag="x"');
    expect(xmlOut).toContain('<vendorExtension mode="keep"><nested value="42"/></vendorExtension>');
    expect(decodeUtf8(entries["documentproperties.xml"]!)).toBe("<properties custom='untouched'/>");
    expect(entries["vendor/blob.bin"]).toEqual(opaquePayload);
    expect(readUdf(patched).contentTextPool).toBe("Bölüm! 🌟 son");
  });

  it("uses Unicode code-point positions by default", () => {
    const source = makeSource(
      "A😀B",
      '<paragraph><content startOffset="0" length="3"/></paragraph>'
    );
    const patched = writeUdfTextPoolPatches(source, [
      { startOffset: 1, length: 1, text: "😎" }
    ]);
    expect(readUdf(patched).contentTextPool).toBe("A😎B");
  });

  it("keeps equal-length patch compatibility for pools with no range references", () => {
    const source = readUdf(writeZipContainer({
      "content.xml": "<template><content><![CDATA[text]]></content></template>"
    }));
    const output = writeUdfTextPoolPatches(source, [
      { startOffset: 0, length: 4, text: "word" }
    ]);
    expect(readUdf(output).contentTextPool).toBe("word");
  });

  it("returns the byte-identical original archive when there are no patches", () => {
    const original = writeZipContainer({
      "content.xml": "<template><content><![CDATA[text]]></content></template>",
      "other.bin": new Uint8Array([3, 2, 1])
    });
    expect(writeUdfTextPoolPatches(readUdf(original), [])).toEqual(original);
    expect(writeUdfTextPoolEdits(readUdf(original), [])).toEqual(original);
  });

  it("rejects length-changing, out-of-range, and overlapping equal-length patches", () => {
    const source = makeSource(
      "abcdef",
      '<paragraph><content startOffset="0" length="6"/></paragraph>'
    );
    expect(() => writeUdfTextPoolPatches(source, [
      { startOffset: 0, length: 2, text: "long" }
    ])).toThrow(/equal-length/u);
    expect(() => writeUdfTextPoolPatches(source, [
      { startOffset: 5, length: 2, text: "xy" }
    ])).toThrow(/beyond/u);
    expect(() => writeUdfTextPoolPatches(source, [
      { startOffset: 0, length: 3, text: "ABC" },
      { startOffset: 2, length: 2, text: "DE" }
    ])).toThrow(/overlap/u);
  });

  it("inserts inside a referenced range and shifts every later reference", () => {
    const source = makeSource(
      "alpha\nbeta\n",
      '<paragraph><content startOffset="0" length="6"/></paragraph>' +
      '<paragraph><content startOffset="6" length="5"/></paragraph>',
      '<vendorExtension offset="untouched"/>'
    );
    const output = writeUdfTextPoolEdits(source, [
      { startOffset: 5, deleteLength: 0, text: "!" }
    ]);
    const xml = patchedXml(output);
    expect(readUdf(output).contentTextPool).toBe("alpha!\nbeta\n");
    expect(xml).toContain('startOffset="0" length="7"');
    expect(xml).toContain('startOffset="7" length="5"');
    expect(xml).toContain('<vendorExtension offset="untouched"/>');
  });

  it("deletes inside a range and rebases following range offsets", () => {
    const source = makeSource(
      "alpha\nbeta\n",
      '<paragraph><content startOffset="0" length="6"/></paragraph>' +
      "<paragraph><content length='5' startOffset='6'/></paragraph>"
    );
    const output = writeUdfTextPoolEdits(source, [
      { startOffset: 1, deleteLength: 2, text: "" }
    ]);
    const xml = patchedXml(output);
    expect(readUdf(output).contentTextPool).toBe("aha\nbeta\n");
    expect(xml).toContain('startOffset="0" length="4"');
    expect(xml).toContain("length='5' startOffset='4'");
  });

  it("attaches a boundary insertion to the following range", () => {
    const source = makeSource(
      "alpha\nbeta\n",
      '<paragraph><content startOffset="0" length="6"/></paragraph>' +
      '<paragraph><content startOffset="6" length="5"/></paragraph>'
    );
    const output = writeUdfTextPoolEdits(source, [
      { startOffset: 6, deleteLength: 0, text: "X" }
    ]);
    const xml = patchedXml(output);
    expect(readUdf(output).contentTextPool).toBe("alpha\nXbeta\n");
    expect(xml).toContain('startOffset="0" length="6"');
    expect(xml).toContain('startOffset="6" length="6"');
  });

  it("replaces a whole range with a longer string and shifts later text", () => {
    const source = makeSource(
      "one\ntwo\n",
      '<paragraph><content startOffset="0" length="4"/></paragraph>' +
      '<paragraph><content startOffset="4" length="4"/></paragraph>'
    );
    const output = writeUdfTextPoolEdits(source, [
      { startOffset: 0, deleteLength: 4, text: "first\n" }
    ]);
    const xml = patchedXml(output);
    expect(readUdf(output).contentTextPool).toBe("first\ntwo\n");
    expect(xml).toContain('startOffset="0" length="6"');
    expect(xml).toContain('startOffset="6" length="4"');
  });

  it("rejects edits crossing a range boundary or inserting into an unreferenced gap", () => {
    const source = makeSource(
      "alpha\nbeta\n",
      '<paragraph><content startOffset="0" length="6"/></paragraph>' +
      '<paragraph><content startOffset="6" length="5"/></paragraph>'
    );
    expect(() => writeUdfTextPoolEdits(source, [
      { startOffset: 4, deleteLength: 4, text: "new" }
    ])).toThrow(/boundary/u);
    expect(() => writeUdfTextPoolEdits(source, [
      { startOffset: 20, deleteLength: 0, text: "x" }
    ])).toThrow(/beyond/u);
    const gapSource = makeSource(
      "aa__bb",
      '<paragraph><content startOffset="0" length="2"/></paragraph>' +
      '<paragraph><content startOffset="4" length="2"/></paragraph>'
    );
    expect(() => writeUdfTextPoolEdits(gapSource, [
      { startOffset: 3, deleteLength: 0, text: "x" }
    ])).toThrow(/not be covered/u);
  });

  it("rejects incomplete and malformed offset references before editing", () => {
    const source = makeSource(
      "abc",
      '<paragraph><content startOffset="0"/></paragraph>'
    );
    const inventory = inspectUdfSourcePreservation(source);
    expect(inventory.canPatchTextPoolSafely).toBe(true);
    expect(inventory.canReindexTextPoolSafely).toBe(false);
    expect(inventory.reindexLimitations.join(" ")).toMatch(/only one/u);
    expect(() => writeUdfTextPoolEdits(source, [
      { startOffset: 0, deleteLength: 1, text: "A" }
    ])).toThrow(/cannot be safely rebased/u);
  });

  it("rebases UTF-16 offsets only when explicitly requested", () => {
    const source = makeSource(
      "A😀B",
      '<paragraph><content startOffset="0" length="1"/></paragraph>' +
      '<paragraph><content startOffset="3" length="1"/></paragraph>'
    );
    const output = writeUdfTextPoolEdits(
      source,
      [{ startOffset: 0, deleteLength: 1, text: "XY" }],
      { offsetUnit: "utf16" }
    );
    expect(readUdf(output).contentTextPool).toBe("XY😀B");
    expect(patchedXml(output)).toContain('startOffset="4" length="1"');
  });

  it("appends a direct body paragraph before the footer and extends the text pool", () => {
    const source = makeSource(
      "one\\n",
      '<paragraph id="first"><content startOffset="0" length="4"/></paragraph>' +
      '<footer keep="yes"/>'
    );
    const output = insertUdfParagraph(source, "two");
    const xml = patchedXml(output);
    const result = readUdf(output);
    expect(result.contentTextPool).toBe("one\\ntwo\\n");
    expect(xml).toContain('<paragraph Alignment="0"><content startOffset="4" length="4" family="Times New Roman" size="12" /></paragraph>');
    expect(xml.indexOf('<paragraph Alignment="0">')).toBeLessThan(xml.indexOf('<footer keep="yes"/>'));
    expect(xml).toContain('<paragraph id="first">');
    expect(extractUdfPlainText(result).text).toBe("one\\ntwo");
  });

  it("inserts a direct body paragraph after the selected paragraph", () => {
    const source = makeSource(
      "one\\ntwo\\n",
      '<paragraph id="first"><content startOffset="0" length="4"/></paragraph>' +
      '<table><row><cell /></row></table>' +
      '<paragraph id="second"><content startOffset="4" length="4"/></paragraph>'
    );
    const output = insertUdfParagraph(source, "middle", { afterParagraphIndex: 0, alignmentCode: 1 });
    const xml = patchedXml(output);
    expect(xml.indexOf('<paragraph id="first">')).toBeLessThan(xml.indexOf('<paragraph Alignment="1">'));
    expect(xml.indexOf('<paragraph Alignment="1">')).toBeLessThan(xml.indexOf("<table>"));
    expect(xml).toContain('startOffset="8" length="7"');
    expect(readUdf(output).contentTextPool).toBe("one\\ntwo\\nmiddle\\n");
  });

  it("removes a direct paragraph and rebases the remaining body ranges", () => {
    const source = makeSource(
      "one\\ntwo\\n",
      '<paragraph id="first"><content startOffset="0" length="4"/></paragraph>' +
      '<paragraph id="second"><content startOffset="4" length="4"/></paragraph>',
      '<vendorExtension keep="yes"/>'
    );
    const output = removeUdfParagraph(source, 0);
    const xml = patchedXml(output);
    expect(readUdf(output).contentTextPool).toBe("two\\n");
    expect(xml).not.toContain('id="first"');
    expect(xml).toContain('<paragraph id="second"><content startOffset="0" length="4"/></paragraph>');
    expect(xml).toContain('<vendorExtension keep="yes"/>');
    expect(extractUdfPlainText(readUdf(output)).text).toBe("two");
  });

  it("removes a paragraph with adjacent run ranges as one contiguous text-pool span", () => {
    const source = makeSource(
      "ab\\ncd\\n",
      '<paragraph id="first"><content startOffset="0" length="1"/><content startOffset="1" length="2"/></paragraph>' +
      '<paragraph id="second"><content startOffset="3" length="3"/></paragraph>'
    );
    const output = removeUdfParagraph(source, 0);
    expect(readUdf(output).contentTextPool).toBe("cd\\n");
    expect(patchedXml(output)).toContain('startOffset="0" length="3"');
  });

  it("rejects paragraph removal when its text range is shared outside the paragraph", () => {
    const source = makeSource(
      "text\\n",
      '<paragraph id="first"><content startOffset="0" length="5"/></paragraph>' +
      '<paragraph id="second"><content startOffset="0" length="5"/></paragraph>'
    );
    expect(() => removeUdfParagraph(source, 0)).toThrow(/referenced by another XML element/u);
  });

  it("rejects paragraph removal when its own pool allocation has gaps", () => {
    const source = makeSource(
      "abcde",
      '<paragraph id="first"><content startOffset="0" length="2"/><content startOffset="3" length="1"/></paragraph>'
    );
    expect(() => removeUdfParagraph(source, 0)).toThrow(/non-contiguous/u);
  });

  it("rejects source layouts with multiple CDATA sections rather than normalizing them", () => {
    const source = readUdf(writeZipContainer({
      "content.xml": "<template><content><![CDATA[ab]]><![CDATA[cd]]></content></template>"
    }));
    const inventory = inspectUdfSourcePreservation(source);
    expect(inventory.canPatchTextPoolSafely).toBe(false);
    expect(inventory.limitations[0]).toMatch(/one direct CDATA/u);
    expect(() => writeUdfTextPoolPatches(source, [
      { startOffset: 0, length: 1, text: "A" }
    ])).toThrow(/not eligible/u);
  });

  it("splits CDATA terminators safely and rejects XML-forbidden characters", () => {
    const source = makeSource(
      "abc",
      '<paragraph><content startOffset="0" length="3"/></paragraph>'
    );
    const patched = writeUdfTextPoolPatches(source, [
      { startOffset: 0, length: 3, text: "]]>" }
    ]);
    expect(readUdf(patched).contentTextPool).toBe("]]>");
    expect(() => writeUdfTextPoolEdits(source, [
      { startOffset: 0, deleteLength: 3, text: "a\u0001c" }
    ])).toThrow(/XML 1\.0/u);
  });
});
