import { describe, expect, it } from "vitest";
import {
  DEFAULT_PAGE_NUMBER_FORMAT,
  createPageNumberAttributes,
  formatPageNumberText,
  pageNumberText,
  parsePageNumberFormat,
  removePageNumberAttributes,
  sectionApplies
} from "./page-number.js";

describe("page-number section attributes", () => {
  it("creates and parses a centered page number", () => {
    const attributes = createPageNumberAttributes(DEFAULT_PAGE_NUMBER_FORMAT);
    expect(attributes["pageNumber-spec"]).toBe("BSP32_40");
    expect(attributes["pageNumber-foreStr"]).toBe("Sayfa ");

    const format = parsePageNumberFormat(attributes)!;
    expect(format.alignment).toBe("center");
    expect(format.showTotal).toBe(false);
    expect(format.before).toBe("Sayfa ");
    expect(format.startNumber).toBe(1);
  });

  it("round-trips alignment, total-page and font options", () => {
    const attributes = createPageNumberAttributes({
      ...DEFAULT_PAGE_NUMBER_FORMAT,
      alignment: "right",
      showTotal: true,
      separator: " / ",
      before: "Sayfa ",
      after: "",
      fontFamily: "Times New Roman",
      fontSize: 9,
      bold: true,
      italic: true,
      underline: true,
      color: "-16777216",
      startNumber: 4
    });

    const format = parsePageNumberFormat(attributes)!;
    expect(format.alignment).toBe("right");
    expect(format.showTotal).toBe(true);
    expect(format.separator).toBe(" / ");
    expect(format.fontFamily).toBe("Times New Roman");
    expect(format.fontSize).toBe(9);
    expect(format.bold).toBe(true);
    expect(format.italic).toBe(true);
    expect(format.underline).toBe(true);
    expect(format.color).toBe("-16777216");
    expect(format.startNumber).toBe(4);
  });

  it("formats page numbers with and without the total", () => {
    const base = { ...DEFAULT_PAGE_NUMBER_FORMAT, before: "Sayfa " };
    expect(formatPageNumberText(base, 2, 5)).toBe("Sayfa 2");
    expect(formatPageNumberText({ ...base, showTotal: true, separator: "/" }, 2, 5)).toBe("Sayfa 2/5");
  });

  it("renders the current page with alignment and marks", () => {
    const attributes = createPageNumberAttributes({
      ...DEFAULT_PAGE_NUMBER_FORMAT,
      alignment: "left",
      before: "s. ",
      fontSize: 8,
      bold: true
    });
    const rendered = pageNumberText(attributes, 2, 10)!;
    expect(rendered.text).toBe("s. 3");
    expect(rendered.alignment).toBe("left");
    expect(rendered.marks).toMatchObject({ fontSize: 8, bold: true });
  });

  it("honours start/stop page ranges", () => {
    const firstOnly = { ...createPageNumberAttributes(DEFAULT_PAGE_NUMBER_FORMAT), stopPage: "1" };
    expect(sectionApplies(firstOnly, 0)).toBe(true);
    expect(sectionApplies(firstOnly, 1)).toBe(false);

    const afterFirst = { ...createPageNumberAttributes(DEFAULT_PAGE_NUMBER_FORMAT), startPage: "2" };
    expect(sectionApplies(afterFirst, 0)).toBe(false);
    expect(sectionApplies(afterFirst, 1)).toBe(true);
  });

  it("converts CSS colors to ARGB for storage and back to CSS for display", () => {
    const attributes = createPageNumberAttributes({ ...DEFAULT_PAGE_NUMBER_FORMAT, color: "#ff0000" });
    expect(attributes["pageNumber-color"]).toBe(String((0xffff0000 | 0)));
    const rendered = pageNumberText(attributes, 0, 1)!;
    expect(rendered.marks.color).toBe("#ff0000");

    const parsed = parsePageNumberFormat({
      "pageNumber-spec": "BSP32_40",
      "pageNumber-color": "-16777216"
    })!;
    expect(parsed.color).toBe("-16777216");
    expect(pageNumberText({ "pageNumber-spec": "BSP32_40", "pageNumber-color": "-16777216" }, 0, 1)!.marks.color)
      .toBe("#000000");
  });

  it("removes only page-number attributes", () => {
    const attributes = { ...createPageNumberAttributes(DEFAULT_PAGE_NUMBER_FORMAT), startPage: "2", custom: "x" };
    const cleaned = removePageNumberAttributes(attributes);
    expect(cleaned).toEqual({ startPage: "2", custom: "x" });
  });
});
