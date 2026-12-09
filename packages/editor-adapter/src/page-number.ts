import type { PageSectionAttributes, TextAlignment, TextMarks } from "@udf-js/core";

const SPEC_PREFIX = "BSP32_";
const BASE_BIT = 8;
const CENTER_BIT = 32;
const RIGHT_BIT = 64;
const TOTAL_BIT = 2048;

export interface PageNumberFormat {
  alignment: TextAlignment;
  showTotal: boolean;
  separator: string;
  before: string;
  after: string;
  fontFamily: string;
  fontSize: number;
  bold: boolean;
  italic: boolean;
  underline: boolean;
  color?: string;
  startNumber: number;
  startPage?: number;
  stopPage?: number;
}

export interface RenderedPageNumber {
  text: string;
  alignment: TextAlignment;
  marks: TextMarks;
}

export const DEFAULT_PAGE_NUMBER_FORMAT: PageNumberFormat = {
  alignment: "center",
  showTotal: false,
  separator: "/",
  before: "Sayfa ",
  after: "",
  fontFamily: "Arial",
  fontSize: 10,
  bold: false,
  italic: false,
  underline: false,
  startNumber: 1
};

function positiveInteger(value: string | undefined): number | undefined {
  const parsed = Number.parseInt(value ?? "", 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : undefined;
}

function specBits(attributes: PageSectionAttributes): number {
  const match = /(\d+)(?:\.\d+)?\s*$/u.exec(attributes["pageNumber-spec"] ?? "");
  return match ? Number(match[1]) : 0;
}

function flag(value: string | undefined): boolean {
  return /^(?:true|1)$/iu.test(value ?? "");
}

function colorValue(value: string | undefined): string | undefined {
  if (!value) return undefined;
  if (/^-?\d+$/u.test(value.trim())) {
    const argb = Number(value) >>> 0;
    const channel = (shift: number) => ((argb >>> shift) & 0xff).toString(16).padStart(2, "0");
    return "#" + channel(16) + channel(8) + channel(0);
  }
  return value;
}

/** Decodes the observed UYAP page-number section attributes. */
export function parsePageNumberFormat(attributes: PageSectionAttributes): PageNumberFormat | undefined {
  if (!attributes["pageNumber-spec"]) return undefined;
  const bits = specBits(attributes);
  const fontSize = Number(attributes["pageNumber-fontSize"]);
  const format: PageNumberFormat = {
    alignment: bits & RIGHT_BIT ? "right" : bits & CENTER_BIT ? "center" : "left",
    showTotal: (bits & TOTAL_BIT) !== 0,
    separator: attributes["pageNumber-seperator"] ?? "/",
    before: attributes["pageNumber-foreStr"] ?? "",
    after: attributes["pageNumber-afterStr"] ?? "",
    fontFamily: attributes["pageNumber-fontFace"] ?? "Arial",
    fontSize: Number.isFinite(fontSize) && fontSize > 0 ? fontSize : 10,
    bold: flag(attributes["pageNumber-fontBold"]),
    italic: flag(attributes["pageNumber-fontItalic"]),
    underline: flag(attributes["pageNumber-fontUnderline"]),
    startNumber: positiveInteger(attributes["pageNumber-pageStartNumStr"]) ?? 1
  };
  if (attributes["pageNumber-color"] !== undefined) format.color = attributes["pageNumber-color"];
  const startPage = positiveInteger(attributes.startPage);
  const stopPage = positiveInteger(attributes.stopPage);
  if (startPage !== undefined) format.startPage = startPage;
  if (stopPage !== undefined) format.stopPage = stopPage;
  return format;
}

/** Whether a header/footer section is visible on a zero-based page index. */
export function sectionApplies(attributes: PageSectionAttributes, pageIndex: number): boolean {
  const page = pageIndex + 1;
  const start = positiveInteger(attributes.startPage);
  const stop = positiveInteger(attributes.stopPage);
  if (stop === 1 && start === undefined) return page === 1;
  if (start === 2 && stop === undefined) return page >= 2;
  if (start !== undefined && page < start) return false;
  if (stop !== undefined && page > stop) return false;
  return true;
}

export function formatPageNumberText(format: PageNumberFormat, pageNumber: number, totalPages: number): string {
  return format.showTotal
    ? `${format.before}${pageNumber}${format.separator}${totalPages}${format.after}`
    : `${format.before}${pageNumber}${format.after}`;
}

/** Renders the page-number paragraph text for the editor and thumbnails. */
export function pageNumberText(
  attributes: PageSectionAttributes,
  pageIndex: number,
  totalPages: number
): RenderedPageNumber | undefined {
  const format = parsePageNumberFormat(attributes);
  if (!format || !sectionApplies(attributes, pageIndex)) return undefined;
  const pageNumber = format.startNumber + pageIndex;
  return {
    text: formatPageNumberText(format, pageNumber, totalPages),
    alignment: format.alignment,
    marks: {
      fontFamily: format.fontFamily,
      fontSize: format.fontSize,
      ...(format.bold ? { bold: true } : {}),
      ...(format.italic ? { italic: true } : {}),
      ...(format.underline ? { underline: true } : {}),
      ...(format.color !== undefined ? { color: colorValue(format.color) } : {})
    }
  };
}

/** Builds section attributes that the Writer, PDF and DOCX exporters understand. */
export function createPageNumberAttributes(format: PageNumberFormat): PageSectionAttributes {
  let bits = BASE_BIT;
  if (format.alignment === "center") bits += CENTER_BIT;
  if (format.alignment === "right") bits += RIGHT_BIT;
  if (format.showTotal) bits += TOTAL_BIT;

  const attributes: Record<string, string> = {
    "pageNumber-spec": SPEC_PREFIX + bits,
    "pageNumber-fontFace": format.fontFamily,
    "pageNumber-fontSize": String(format.fontSize),
    "pageNumber-fontBold": format.bold ? "true" : "false",
    "pageNumber-fontItalic": format.italic ? "true" : "false",
    "pageNumber-fontUnderline": format.underline ? "true" : "false",
    "pageNumber-foreStr": format.before,
    "pageNumber-afterStr": format.after
  };
  if (format.separator !== "/") attributes["pageNumber-seperator"] = format.separator;
  if (format.color !== undefined) attributes["pageNumber-color"] = toArgb(format.color);
  if (format.startNumber > 1) attributes["pageNumber-pageStartNumStr"] = String(format.startNumber);
  return attributes;
}

function toArgb(value: string): string {
  const trimmed = value.trim();
  if (/^-?\d+$/u.test(trimmed)) return trimmed;
  const match = /^#([0-9a-f]{3}|[0-9a-f]{6})$/iu.exec(trimmed);
  if (match) {
    let hex = match[1]!;
    if (hex.length === 3) hex = hex.split("").map((part) => part + part).join("");
    const red = Number.parseInt(hex.slice(0, 2), 16);
    const green = Number.parseInt(hex.slice(2, 4), 16);
    const blue = Number.parseInt(hex.slice(4, 6), 16);
    return String((0xff000000 | (red << 16) | (green << 8) | blue) | 0);
  }
  return trimmed;
}

export function removePageNumberAttributes(attributes: PageSectionAttributes): PageSectionAttributes {
  return Object.fromEntries(
    Object.entries(attributes).filter(([key]) => !key.startsWith("pageNumber-"))
  );
}
