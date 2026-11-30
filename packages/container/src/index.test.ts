import { describe, expect, it } from "vitest";
import { readZipContainer, writeZipContainer } from "./index.js";

describe("ZIP container", () => {
  it("reads entries under the configured limits", () => {
    const bytes = writeZipContainer({ "content.xml": "<template/>", "documentproperties.xml": "<properties/>" });
    const entries = readZipContainer(bytes);
    expect(Object.keys(entries).sort()).toEqual(["content.xml", "documentproperties.xml"]);
  });

  it("rejects entry-count and expansion-size limits before extraction", () => {
    const bytes = writeZipContainer({ "a.txt": "a", "b.txt": "b" });
    expect(() => readZipContainer(bytes, { maxEntries: 1 })).toThrow(/entry limit/u);

    const expanded = writeZipContainer({ "a.txt": "a" });
    const tampered = new Uint8Array(expanded);
    const view = new DataView(tampered.buffer, tampered.byteOffset, tampered.byteLength);
    let centralOffset = -1;
    for (let offset = 0; offset < tampered.length - 4; offset += 1) {
      if (view.getUint32(offset, true) === 0x02014b50) {
        centralOffset = offset;
        break;
      }
    }
    expect(centralOffset).toBeGreaterThanOrEqual(0);
    view.setUint32(centralOffset + 24, 100, true);
    expect(() => readZipContainer(tampered, { maxUncompressedBytes: 10 })).toThrow(/uncompressed container/u);
  });

  it("rejects unsafe paths when writing", () => {
    expect(() => writeZipContainer({ "../outside.txt": "no" })).toThrow(/Unsafe archive entry path/u);
    expect(() => writeZipContainer({ "folder\\file.txt": "no" })).toThrow(/Unsafe archive entry path/u);
  });
});
