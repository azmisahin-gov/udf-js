import { describe, expect, it } from "vitest";
import { decodeUtf8, readZipContainer, writeZipContainer } from "@udf-js/container";
import { readUdf } from "./index.js";
import {
  inspectUdfSourcePreservation,
  writeUdfTextPoolPatches
} from "./source-patch.js";

describe("source-aware text-pool patches", () => {
  it("changes an equal-length range and keeps the rest of the XML and opaque ZIP payloads", () => {
    const xml = [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<template format_id="1.8">',
      '<content><![CDATA[Başlık 😀 son]]></content>',
      '<!-- keep this comment -->',
      '<elements custom="keep"><paragraph vendorFlag="x"><content startOffset="0" length="6"/></paragraph></elements>',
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
    expect(inventory.opaqueArchiveEntries.map((entry) => entry.path)).toEqual([
      "documentproperties.xml",
      "vendor/blob.bin"
    ]);

    const patched = writeUdfTextPoolPatches(source, [
      { startOffset: 0, length: 6, text: "Bölüm!" },
      { startOffset: 7, length: 2, text: "🌟" }
    ]);
    const entries = readZipContainer(patched);
    const patchedXml = decodeUtf8(entries["content.xml"]!);

    expect(patchedXml).toContain("<!-- keep this comment -->");
    expect(patchedXml).toContain('<elements custom="keep">');
    expect(patchedXml).toContain('vendorFlag="x"');
    expect(patchedXml).toContain('<vendorExtension mode="keep"><nested value="42"/></vendorExtension>');
    expect(decodeUtf8(entries["documentproperties.xml"]!)).toBe("<properties custom='untouched'/>");
    expect(entries["vendor/blob.bin"]).toEqual(opaquePayload);
    expect(readUdf(patched).contentTextPool).toBe("Bölüm! 🌟 son");
  });

  it("uses Unicode code-point positions by default", () => {
    const xml = '<template><content><![CDATA[A😀B]]></content><elements /></template>';
    const source = readUdf(writeZipContainer({ "content.xml": xml }));
    const patched = writeUdfTextPoolPatches(source, [
      { startOffset: 1, length: 1, text: "😎" }
    ]);
    expect(readUdf(patched).contentTextPool).toBe("A😎B");
  });

  it("returns the byte-identical original archive when there are no patches", () => {
    const original = writeZipContainer({
      "content.xml": "<template><content><![CDATA[text]]></content></template>",
      "other.bin": new Uint8Array([3, 2, 1])
    });
    expect(writeUdfTextPoolPatches(readUdf(original), [])).toEqual(original);
  });

  it("rejects length-changing, out-of-range, and overlapping patches", () => {
    const source = readUdf(writeZipContainer({
      "content.xml": "<template><content><![CDATA[abcdef]]></content></template>"
    }));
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
    const source = readUdf(writeZipContainer({
      "content.xml": "<template><content><![CDATA[abc]]></content></template>"
    }));
    const patched = writeUdfTextPoolPatches(source, [
      { startOffset: 0, length: 3, text: "]]>" }
    ]);
    expect(readUdf(patched).contentTextPool).toBe("]]>");
    expect(() => writeUdfTextPoolPatches(source, [
      { startOffset: 0, length: 3, text: "a\u0001c" }
    ])).toThrow(/XML 1\.0/u);
  });
});
