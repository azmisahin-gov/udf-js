import { getXmlChild, getXmlChildren, getXmlText, type XmlElement } from "@udf-js/xml";
import type { UdfReadResult } from "./index.js";
import { createUdfTextPoolView, type UdfOffsetUnit, type UdfTextPoolView } from "./text-pool.js";

export interface UdfPreviewMarks {
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  strikethrough?: boolean;
  subscript?: boolean;
  superscript?: boolean;
  fontFamily?: string;
  fontSizePt?: number;
  foreground?: string;
  background?: string;
}

export interface UdfPreviewTextRun {
  type: "text";
  text: string;
  marks: UdfPreviewMarks;
}

export interface UdfPreviewTabRun {
  type: "tab";
  text: string;
  marks: UdfPreviewMarks;
}

export interface UdfPreviewImageRun {
  type: "image";
  alt: string;
  dataUrl?: string;
  sourceWidth?: string;
  sourceHeight?: string;
  widthPt?: number;
  heightPt?: number;
}

export type UdfPreviewInline = UdfPreviewTextRun | UdfPreviewTabRun | UdfPreviewImageRun;

export type UdfPreviewAlignment = "left" | "center" | "right" | "justify";

export interface UdfPreviewParagraph {
  type: "paragraph";
  runs: UdfPreviewInline[];
  alignmentCode?: string;
  alignment?: UdfPreviewAlignment;
  leftIndentPt?: number;
  rightIndentPt?: number;
  firstLineIndentPt?: number;
  /** UDF Hanging value: continuation lines are indented by this amount. */
  hangingPt?: number;
  lineSpacing?: number;
  spaceBeforePt?: number;
  spaceAfterPt?: number;
  tabStops?: Array<{ positionPt: number; alignmentCode: number; leaderCode: number }>;
  attributes: Readonly<Record<string, string>>;
  listMarker?: string;
}

export interface UdfPreviewTableCell {
  blocks: UdfPreviewBlock[];
  attributes: Readonly<Record<string, string>>;
  colSpan?: number;
  rowSpan?: number;
  verticalAlign?: "top" | "middle" | "bottom";
  backgroundColor?: string;
  borderTop?: string;
  borderRight?: string;
  borderBottom?: string;
  borderLeft?: string;
}

export interface UdfPreviewTableRow {
  attributes: Readonly<Record<string, string>>;
  heightPt?: number;
  cells: UdfPreviewTableCell[];
}

export interface UdfPreviewTable {
  type: "table";
  rows: UdfPreviewTableRow[];
  attributes: Readonly<Record<string, string>>;
  /** Source columnSpans values, treated as point-like preview widths. */
  columnWidthsPt?: number[];
}

export interface UdfPreviewImage {
  type: "image";
  alt: string;
  dataUrl?: string;
  sourceWidth?: string;
  sourceHeight?: string;
  widthPt?: number;
  heightPt?: number;
}

export interface UdfPreviewPageBreak {
  type: "pageBreak";
}

export type UdfPreviewBlock =
  | UdfPreviewParagraph
  | UdfPreviewTable
  | UdfPreviewImage
  | UdfPreviewPageBreak;

export interface UdfPreviewPage {
  blocks: UdfPreviewBlock[];
}

export interface UdfPreviewBackground {
  dataUrl?: string;
  leftMarginPt?: number;
  topMarginPt?: number;
  rightMarginPt?: number;
  bottomMarginPt?: number;
}

export interface UdfPageGeometry {
  sizeLabel: string;
  widthMm: number;
  heightMm: number;
  orientation: "portrait" | "landscape";
  marginsPt: { top: number; right: number; bottom: number; left: number };
  usedFallback: boolean;
}

export interface UdfPagePreview {
  pages: UdfPreviewPage[];
  header: UdfPreviewBlock[];
  footer: UdfPreviewBlock[];
  headerAttributes: Readonly<Record<string, string>>;
  footerAttributes: Readonly<Record<string, string>>;
  /** Resolved base style selected by the elements resolver, when present. */
  defaultMarks: UdfPreviewMarks;
  /** Raw pageFormat values, preserved alongside the preview interpretation. */
  pageFormat: Readonly<Record<string, string>>;
  /** Letterhead/background image declared under properties/bgImage. */
  background?: UdfPreviewBackground;
  pageGeometry: UdfPageGeometry;
  offsetUnit: UdfOffsetUnit;
  warnings: string[];
}

export interface UdfPagePreviewOptions {
  /** Defaults to Unicode code points, as used by independent UDF parser/writer implementations. */
  offsetUnit?: UdfOffsetUnit;
}

const MAX_INLINE_IMAGE_BASE64 = 128 * 1024 * 1024;
const SAFE_COLOR = /^(?:#(?:[0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})|black|white|red|green|blue|gray|grey|yellow|navy|teal|maroon|purple|silver)$/iu;
const SAFE_FONT_FAMILY = /^[\p{L}\p{N} _,-]{1,80}$/u;

function enabled(value: string | undefined): boolean {
  const normalized = (value ?? "").trim().split(".")[0];
  return /^(?:true|1|yes)$/iu.test(normalized);
}

function safeColor(value: string | undefined): string | undefined {
  const normalized = value?.trim();
  if (!normalized) return undefined;
  if (SAFE_COLOR.test(normalized)) return normalized;

  // UDF text and table colors are commonly signed ARGB integers. Values
  // confined to 24 bits are treated as opaque RGB (table fills can be unsigned).
  const numeric = Number(normalized);
  if (!Number.isSafeInteger(numeric) || numeric < -2147483648 || numeric > 0xffffffff) {
    return undefined;
  }
  if (numeric >= 0 && numeric <= 0xffffff) {
    return "#" + numeric.toString(16).padStart(6, "0");
  }

  const argb = numeric >>> 0;
  const alpha = (argb >>> 24) & 0xff;
  const red = (argb >>> 16) & 0xff;
  const green = (argb >>> 8) & 0xff;
  const blue = argb & 0xff;
  if (alpha === 0xff) {
    return "#" + [red, green, blue].map((part) => part.toString(16).padStart(2, "0")).join("");
  }
  return "rgba(" + red + ", " + green + ", " + blue + ", " + Number((alpha / 255).toFixed(3)) + ")";
}

/** Converts a recognized CSS color or UDF signed/unsigned ARGB integer to CSS. */
export function udfColorToCss(value: string | undefined): string | undefined {
  return safeColor(value);
}

function mergeMarks(parent: UdfPreviewMarks, attributes: Record<string, string>): UdfPreviewMarks {
  const result: UdfPreviewMarks = { ...parent };
  if (Object.hasOwn(attributes, "bold")) result.bold = enabled(attributes.bold);
  if (Object.hasOwn(attributes, "italic")) result.italic = enabled(attributes.italic);
  if (Object.hasOwn(attributes, "underline")) result.underline = enabled(attributes.underline);
  if (Object.hasOwn(attributes, "strikethrough")) result.strikethrough = enabled(attributes.strikethrough);
  if (Object.hasOwn(attributes, "subscript")) result.subscript = enabled(attributes.subscript);
  if (Object.hasOwn(attributes, "superscript")) result.superscript = enabled(attributes.superscript);

  const family = attributes.family?.trim();
  if (family && SAFE_FONT_FAMILY.test(family)) result.fontFamily = family;

  const size = Number(attributes.size);
  if (attributes.size !== undefined && Number.isFinite(size) && size > 0 && size <= 72) {
    // UDF's exact unit has not been authoritatively confirmed. This is a
    // conventional-point approximation for preview only, never for writing.
    result.fontSizePt = size;
  }

  const foreground = safeColor(attributes.foreground);
  const background = safeColor(attributes.background);
  if (foreground) result.foreground = foreground;
  if (background) result.background = background;
  return result;
}

function textFromRange(
  element: XmlElement,
  pool: UdfTextPoolView,
  warnings: Set<string>
): string | undefined {
  const startValue = element.attributes.startOffset;
  const lengthValue = element.attributes.length;
  if (startValue === undefined && lengthValue === undefined) return undefined;

  const start = Number(startValue);
  const length = Number(lengthValue);
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(length) || start < 0 || length < 0) {
    warnings.add("A preview text range has an invalid startOffset or length and was skipped.");
    return "";
  }

  const end = start + length;
  if (!Number.isSafeInteger(end) || start > pool.length) {
    warnings.add("A preview text range points outside the text pool and was skipped.");
    return "";
  }
  if (end > pool.length) {
    warnings.add("A preview text range extends beyond the text pool and was clipped.");
    return pool.slice(start);
  }
  return pool.slice(start, end);
}

function compactBase64(value: string): string {
  return value
    .replace(/\s+/gu, "")
    .replace(/-/gu, "+")
    .replace(/_/gu, "/");
}

function imageDataUrl(element: XmlElement, warnings: Set<string>): string | undefined {
  return imageDataUrlFrom(element.attributes.imageData, warnings);
}

function imageDataUrlFrom(rawValue: string | undefined, warnings: Set<string>): string | undefined {
  const value = rawValue?.trim();
  if (!value) return undefined;

  const known = [
    { signature: "iVBORw0KGgo", mime: "image/png" },
    { signature: "/9j/", mime: "image/jpeg" },
    { signature: "R0lGOD", mime: "image/gif" },
    { signature: "Qk", mime: "image/bmp" },
    { signature: "UklGR", mime: "image/webp" }
  ];
  let payload = value;
  let mime: string | undefined;
  if (value.startsWith("data:")) {
    const match = /^data:(image\/(?:png|jpe?g|gif|bmp|webp));base64,([\s\S]*)$/u.exec(value);
    if (!match) {
      warnings.add("An embedded image data URI used an unsupported or invalid format and was replaced by a placeholder.");
      return undefined;
    }
    mime = match[1]!.replace("image/jpg", "image/jpeg");
    payload = compactBase64(match[2]!);
  } else {
    payload = compactBase64(payload);
    mime = known.find((item) => payload.startsWith(item.signature))?.mime;
  }

  if (payload.length > MAX_INLINE_IMAGE_BASE64) {
    warnings.add("An embedded image exceeded the preview limit and was replaced by a placeholder.");
    return undefined;
  }
  const padded = payload + "=".repeat((4 - (payload.length % 4)) % 4);
  if (!mime || !/^[A-Za-z0-9+/]*={0,2}$/u.test(padded)) {
    warnings.add("An image payload was retained in the source but not displayed because its PNG/JPEG/GIF/BMP/WebP signature was not recognized.");
    return undefined;
  }
  return "data:" + mime + ";base64," + padded;
}

function imageRun(element: XmlElement, warnings: Set<string>): UdfPreviewImageRun {
  return {
    type: "image",
    alt: "UDF belgesine gömülü görsel",
    dataUrl: imageDataUrl(element, warnings),
    sourceWidth: element.attributes.width,
    sourceHeight: element.attributes.height,
    widthPt: finiteAttribute(element.attributes, ["width"], 1, 2000),
    heightPt: finiteAttribute(element.attributes, ["height"], 1, 2000)
  };
}

function collectInlines(
  element: XmlElement,
  pool: UdfTextPoolView,
  warnings: Set<string>,
  inheritedMarks: UdfPreviewMarks = {}
): UdfPreviewInline[] {
  if (element.name === "image") return [imageRun(element, warnings)];

  const marks = mergeMarks(inheritedMarks, element.attributes);
  if (element.name === "tab") {
    const rangedText = textFromRange(element, pool, warnings);
    const value = rangedText === undefined ? getXmlText(element) : rangedText;
    return [{ type: "tab", text: value || "\t", marks }];
  }
  if (element.name === "content" || element.name === "space") {
    const rangedText = textFromRange(element, pool, warnings);
    const value = rangedText === undefined ? getXmlText(element) : rangedText;
    return value ? [{ type: "text", text: value, marks }] : [];
  }

  return getXmlChildren(element).flatMap((child) => collectInlines(child, pool, warnings, marks));
}

function parseTabStops(value: string | undefined, warnings: Set<string>): UdfPreviewParagraph["tabStops"] {
  if (value === undefined || value.trim() === "") return undefined;
  const stops: NonNullable<UdfPreviewParagraph["tabStops"]> = [];
  for (const [index, token] of value.split(",").entries()) {
    const match = /^\s*(\d+(?:\.\d+)?)\s*:\s*(\d+)\s*:\s*(\d+)\s*$/u.exec(token);
    if (!match) {
      warnings.add("A paragraph TabSet entry is invalid and was not interpreted.");
      return undefined;
    }
    const positionPt = Number(match[1]);
    const alignmentCode = Number(match[2]);
    const leaderCode = Number(match[3]);
    if (!Number.isFinite(positionPt) || positionPt < 0 || positionPt > 2000 ||
      !Number.isSafeInteger(alignmentCode) || alignmentCode < 0 || alignmentCode > 9 ||
      !Number.isSafeInteger(leaderCode) || leaderCode < 0 || leaderCode > 9) {
      warnings.add("A paragraph TabSet entry is outside the supported numeric range and was not interpreted.");
      return undefined;
    }
    stops.push({ positionPt, alignmentCode, leaderCode });
    if (index >= 99) {
      warnings.add("A paragraph TabSet exceeded 100 entries; remaining entries were ignored in preview.");
      break;
    }
  }
  return stops;
}

interface UdfListState {
  counters: Map<string, number>;
  activeKey?: string;
}

function alphaLabel(value: number, uppercase: boolean): string {
  let number = Math.max(1, Math.trunc(value));
  let label = "";
  while (number > 0) {
    number -= 1;
    label = String.fromCharCode((uppercase ? 65 : 97) + (number % 26)) + label;
    number = Math.floor(number / 26);
  }
  return label;
}

function romanLabel(value: number): string {
  let number = Math.max(1, Math.min(3999, Math.trunc(value)));
  const pairs: Array<[number, string]> = [
    [1000, "M"], [900, "CM"], [500, "D"], [400, "CD"],
    [100, "C"], [90, "XC"], [50, "L"], [40, "XL"],
    [10, "X"], [9, "IX"], [5, "V"], [4, "IV"], [1, "I"]
  ];
  let label = "";
  for (const [amount, symbol] of pairs) {
    while (number >= amount) {
      label += symbol;
      number -= amount;
    }
  }
  return label;
}

function listMarker(
  attributes: Record<string, string>,
  state: UdfListState,
  warnings: Set<string>
): string | undefined {
  const bulleted = enabled(attributes.Bulleted);
  const numbered = enabled(attributes.Numbered);
  if (!bulleted && !numbered) {
    state.activeKey = undefined;
    for (const key of state.counters.keys()) {
      if (key.startsWith("anonymous:")) state.counters.delete(key);
    }
    return undefined;
  }

  const level = finiteAttribute(attributes, ["ListLevel"], 0, 32) ?? 0;
  const listId = attributes.ListId?.trim() || "anonymous";
  const key = listId + ":" + level + ":" + (numbered ? "number" : "bullet");
  if (listId === "anonymous" && state.activeKey !== key) state.counters.set(key, 0);
  state.activeKey = key;

  if (bulleted) {
    const bulletType = attributes.BulletType ?? "BULLET_TYPE_ELLIPSE";
    const bullets: Record<string, string> = {
      BULLET_TYPE_ELLIPSE: "•",
      BULLET_TYPE_RECTANGLE: "■",
      BULLET_TYPE_ARROW: "➤",
      BULLET_TYPE_DIAMOND: "◆",
      BULLET_TYPE_DIAMOND_2: "◊",
      BULLET_TYPE_TRIANGLE: "▲",
      BULLET_TYPE_RECTANGLE_D: "□"
    };
    if (!bullets[bulletType]) warnings.add("An unknown BulletType value was preserved; a default bullet was shown.");
    return (bullets[bulletType] ?? "•") + " ";
  }

  const count = (state.counters.get(key) ?? 0) + 1;
  state.counters.set(key, count);
  const numberType = attributes.NumberType ?? "NUMBER_TYPE_NUMBER_DOT";
  let value: string;
  switch (numberType) {
    case "NUMBER_TYPE_NUMBER_PARENTHESIS": value = count + ")"; break;
    case "NUMBER_TYPE_CHAR_SMALL_DOT": value = alphaLabel(count, false) + "."; break;
    case "NUMBER_TYPE_CHAR_SMALL_PARENTHESIS": value = alphaLabel(count, false) + ")"; break;
    case "NUMBER_TYPE_CHAR_BIG_DOT": value = alphaLabel(count, true) + "."; break;
    case "NUMBER_TYPE_CHAR_BIG_PARENTHESIS": value = alphaLabel(count, true) + ")"; break;
    case "NUMBER_TYPE_ROMAN_SMALL_DOT": value = romanLabel(count).toLowerCase() + "."; break;
    case "NUMBER_TYPE_ROMAN_SMALL_PARENTHESIS": value = romanLabel(count).toLowerCase() + ")"; break;
    case "NUMBER_TYPE_ROMAN_BIG_DOT": value = romanLabel(count) + "."; break;
    case "NUMBER_TYPE_ROMAN_BIG_PARENTHESIS": value = romanLabel(count) + ")"; break;
    case "NUMBER_TYPE_NUMBER_DOT": value = count + "."; break;
    default:
      warnings.add("An unknown NumberType value was preserved; decimal numbering was shown.");
      value = count + ".";
  }
  return value + " ";
}

function finiteAttribute(
  attributes: Record<string, string>,
  names: string[],
  minimum = -720,
  maximum = 720
): number | undefined {
  for (const name of names) {
    const raw = attributes[name];
    if (raw === undefined || raw.trim() === "") continue;
    const value = Number(raw);
    if (Number.isFinite(value) && value >= minimum && value <= maximum) return value;
  }
  return undefined;
}

function parseAlignment(value: string | undefined): UdfPreviewAlignment | undefined {
  switch ((value ?? "").trim().split(".")[0]) {
    case "0": return "left";
    case "1": return "center";
    case "2": return "right";
    case "3": return "justify";
    default: return undefined;
  }
}

function parseParagraph(
  element: XmlElement,
  pool: UdfTextPoolView,
  warnings: Set<string>,
  defaultMarks: UdfPreviewMarks,
  listState: UdfListState
): UdfPreviewParagraph {
  const marks = mergeMarks(defaultMarks, element.attributes);
  const runs = getXmlChildren(element).flatMap((child) => collectInlines(child, pool, warnings, marks));
  const alignmentCode = element.attributes.Alignment;
  // UDF stores LineSpacing as an increment over single spacing (0.08 -> 1.08).
  const rawLineSpacing = finiteAttribute(element.attributes, ["LineSpacing"], -0.9, 3);
  const lineSpacing = rawLineSpacing === undefined ? undefined : 1 + rawLineSpacing;
  return {
    type: "paragraph",
    runs,
    alignmentCode,
    alignment: parseAlignment(alignmentCode),
    leftIndentPt: finiteAttribute(element.attributes, ["LeftIndent"]),
    rightIndentPt: finiteAttribute(element.attributes, ["RightIndent"]),
    firstLineIndentPt: finiteAttribute(element.attributes, ["FirstLineIndent"]),
    hangingPt: finiteAttribute(element.attributes, ["Hanging"], 0, 720),
    lineSpacing,
    spaceBeforePt: finiteAttribute(element.attributes, ["SpaceAbove", "SpaceBefore"], 0, 720),
    spaceAfterPt: finiteAttribute(element.attributes, ["SpaceBelow", "SpaceAfter"], 0, 720),
    tabStops: parseTabStops(element.attributes.TabSet, warnings),
    attributes: { ...element.attributes },
    listMarker: listMarker(element.attributes, listState, warnings)
  };
}

function parseImage(element: XmlElement, warnings: Set<string>): UdfPreviewImage {
  return imageRun(element, warnings);
}

function parseTableCell(
  cell: XmlElement,
  pool: UdfTextPoolView,
  warnings: Set<string>,
  inheritedAttributes: Record<string, string>,
  defaultMarks: UdfPreviewMarks,
  listState: UdfListState
): UdfPreviewTableCell {
  const attributes = { ...inheritedAttributes, ...cell.attributes };
  const rawColSpan = finiteAttribute(attributes, ["colspan"], 1, 100);
  const rawRowSpan = finiteAttribute(attributes, ["rowspan"], 1, 100);
  const colSpan = rawColSpan === undefined ? undefined : Math.trunc(rawColSpan);
  const rowSpan = rawRowSpan === undefined ? undefined : Math.trunc(rawRowSpan);
  const alignValue = attributes.align?.toLowerCase();
  const verticalAlign =
    alignValue === "vcenter" ? "middle" :
    alignValue === "bottom" ? "bottom" :
    alignValue === "top" ? "top" : undefined;

  const styleValue = attributes.borderStyle?.replace(/^borderStyle-/u, "").toLowerCase();
  const borderName = attributes.border?.toLowerCase();
  const borderWidth = finiteAttribute(attributes, ["borderWidth"], 0, 20) ?? 0.5;
  const borderSpec = finiteAttribute(attributes, ["borderSpec"], 0, 15) ??
    (borderName && borderName !== "bordernone" ? 15 : 0);
  const borderColor = safeColor(attributes.borderColor) ?? "#555555";
  const borderStyle = styleValue && ["none", "solid", "dotted", "dashed", "double"].includes(styleValue)
    ? styleValue
    : "solid";
  const borderFor = (mask: number): string | undefined => {
    if (borderName === "bordernone" || borderStyle === "none" || (Math.trunc(borderSpec) & mask) === 0) {
      return undefined;
    }
    return borderWidth + "pt " + borderStyle + " " + borderColor;
  };

  return {
    blocks: parseBlocks(cell, pool, warnings, defaultMarks, listState),
    attributes: { ...attributes },
    colSpan,
    rowSpan,
    verticalAlign,
    backgroundColor: safeColor(attributes.fillColor),
    borderTop: borderFor(1),
    borderRight: borderFor(2),
    borderBottom: borderFor(4),
    borderLeft: borderFor(8)
  };
}

function parseTable(
  element: XmlElement,
  pool: UdfTextPoolView,
  warnings: Set<string>,
  defaultMarks: UdfPreviewMarks,
  listState: UdfListState
): UdfPreviewTable {
  const rows = getXmlChildren(element, "row").map((row) => ({
    attributes: { ...row.attributes },
    heightPt: finiteAttribute(row.attributes, ["height"], 0, 1000),
    cells: getXmlChildren(row, "cell").map((cell) =>
      parseTableCell(cell, pool, warnings, { ...element.attributes, ...row.attributes }, defaultMarks, listState)
    )
  }));

  const columnWidthsPt = element.attributes.columnSpans
    ?.split(",")
    .slice(0, 100)
    .map((part) => Number(part.trim()))
    .filter((value) => Number.isFinite(value) && value > 0 && value <= 3000);

  if (
    element.attributes.columnSpans &&
    (!columnWidthsPt || columnWidthsPt.length === 0 ||
      columnWidthsPt.length !== element.attributes.columnSpans.split(",").slice(0, 100).length)
  ) {
    warnings.add("A table columnSpans value could not be interpreted completely; automatic column widths are used for invalid columns.");
  }

  return {
    type: "table",
    rows,
    attributes: { ...element.attributes },
    ...(columnWidthsPt && columnWidthsPt.length > 0 ? { columnWidthsPt } : {})
  };
}

function parseBlocks(
  parent: XmlElement,
  pool: UdfTextPoolView,
  warnings: Set<string>,
  defaultMarks: UdfPreviewMarks = {},
  listState: UdfListState = { counters: new Map() }
): UdfPreviewBlock[] {
  const blocks: UdfPreviewBlock[] = [];
  for (const element of getXmlChildren(parent)) {
    switch (element.name) {
      case "paragraph":
        blocks.push(parseParagraph(element, pool, warnings, defaultMarks, listState));
        break;
      case "table":
        blocks.push(parseTable(element, pool, warnings, defaultMarks, listState));
        break;
      case "image":
        blocks.push(parseImage(element, warnings));
        break;
      case "page-break": {
        blocks.push({ type: "pageBreak" });
        // UYAP wraps an editable paragraph inside the page-break node.
        blocks.push(...parseBlocks(element, pool, warnings, defaultMarks, listState).filter(blockHasContent));
        break;
      }
      case "content":
      case "space":
      case "tab": {
        const runs = collectInlines(element, pool, warnings, defaultMarks);
        if (runs.length) {
          blocks.push({
            type: "paragraph",
            runs,
            attributes: {}
          });
        }
        break;
      }
      case "header":
      case "footer":
        // These sections are extracted separately and not duplicated in body.
        break;
      default:
        blocks.push(...parseBlocks(element, pool, warnings, defaultMarks, listState));
        break;
    }
  }
  return blocks;
}

function createPageGeometry(
  pageFormat: Record<string, string>,
  warnings: Set<string>
): UdfPageGeometry {
  const rawSize = pageFormat.mediaSizeName?.trim() ?? "";
  const isA4 = rawSize.toUpperCase() === "A4" || Number.parseFloat(rawSize) === 1;
  const sizeLabel = isA4 ? "A4" : rawSize || "A4 (yaklaşık varsayılan)";
  let widthMm = 210;
  let heightMm = 297;
  let usedFallback = !isA4;

  const rawOrientation = pageFormat.paperOrientation?.trim();
  const orientationCode = rawOrientation?.toLowerCase().split(".")[0];
  let orientation: "portrait" | "landscape" = "portrait";
  if (orientationCode === "0" || rawOrientation?.toLowerCase() === "landscape") {
    orientation = "landscape";
  } else if (orientationCode === "1" || rawOrientation?.toLowerCase() === "portrait") {
    orientation = "portrait";
  } else if (rawOrientation !== undefined) {
    warnings.add("paperOrientation değeri tanınmadı; önizleme dikey A4 varsayılanını kullanıyor.");
    usedFallback = true;
  } else {
    usedFallback = true;
  }
  if (!isA4) {
    warnings.add("mediaSizeName değeri için doğrulanmış kağıt eşlemesi bulunamadı; önizleme A4 boyutunu kullanıyor.");
  }

  const readMargin = (key: string, fallback: number): number => {
    const raw = pageFormat[key];
    if (raw === undefined || raw.trim() === "") return fallback;
    const value = Number(raw);
    if (Number.isFinite(value) && value >= 0 && value <= 360) return value;
    warnings.add(key + " değeri geçersiz aralıkta; yaklaşık kenar boşluğu kullanılıyor.");
    usedFallback = true;
    return fallback;
  };

  const marginsPt = {
    top: readMargin("topMargin", 14.17),
    right: readMargin("rightMargin", 28.35),
    bottom: readMargin("bottomMargin", 14.17),
    left: readMargin("leftMargin", 42.52)
  };
  if (orientation === "landscape") [widthMm, heightMm] = [heightMm, widthMm];

  return { sizeLabel, widthMm, heightMm, orientation, marginsPt, usedFallback };
}

/**
 * Creates a conservative page preview model from observed UDF XML structures.
 * Source attributes are retained. The common A4/orientation/alignment codes
 * and point-based spacing are interpreted for preview; unrecognized values
 * remain raw and produce warnings. This is not a normative UDF schema.
 */
export function extractUdfPagePreview(
  document: UdfReadResult,
  options: UdfPagePreviewOptions = {}
): UdfPagePreview {
  const warnings = new Set<string>();
  const offsetUnit = options.offsetUnit ?? "codePoint";
  const sourceTextPool = document.contentTextPool ?? "";
  const pool = createUdfTextPoolView(sourceTextPool, offsetUnit);
  const elements = getXmlChild(document.xml.root, "elements");
  const properties = getXmlChild(document.xml.root, "properties");
  const pageFormatElement = properties ? getXmlChild(properties, "pageFormat") : undefined;
  const pageFormat = pageFormatElement ? { ...pageFormatElement.attributes } : {};

  if (!elements) {
    const missingElementsWarnings = new Set<string>();
    const pageGeometry = createPageGeometry(pageFormat, missingElementsWarnings);
    return {
      pages: [{ blocks: [] }],
      header: [],
      footer: [],
      headerAttributes: {},
      footerAttributes: {},
      pageFormat,
      pageGeometry,
      defaultMarks: {},
      offsetUnit,
      warnings: ["The template has no elements section for page preview.", ...missingElementsWarnings]
    };
  }

  const resolverName = elements.attributes.resolver;
  const stylesElement = getXmlChild(document.xml.root, "styles");
  const resolverStyle = resolverName && stylesElement
    ? getXmlChildren(stylesElement, "style").find((style) => style.attributes.name === resolverName)
    : undefined;
  const defaultMarks = resolverStyle ? mergeMarks({}, resolverStyle.attributes) : {};
  if (resolverName && !resolverStyle) {
    warnings.add("The elements resolver did not match a named style; page text uses the browser fallback font.");
  }
  const listState: UdfListState = { counters: new Map() };

  const headerElements = getXmlChildren(elements, "header");
  const footerElements = getXmlChildren(elements, "footer");
  if (headerElements.length > 1) warnings.add("Multiple header sections were found; the preview currently shows their combined content.");
  if (footerElements.length > 1) warnings.add("Multiple footer sections were found; the preview currently shows their combined content.");
  const headerAttributes = { ...(headerElements[0]?.attributes ?? {}) };
  const footerAttributes = { ...(footerElements[0]?.attributes ?? {}) };
  const header = headerElements.flatMap((element) =>
    parseBlocks(element, pool, warnings, defaultMarks, listState)
  );
  const footer = footerElements.flatMap((element) =>
    parseBlocks(element, pool, warnings, defaultMarks, listState)
  );
  // Page-number fields are preserved as opaque footer attributes; the preview
  // intentionally does not calculate them.
  const backgroundElement = properties ? getXmlChild(properties, "bgImage") : undefined;
  const background: UdfPreviewBackground | undefined = backgroundElement
    ? {
        dataUrl: imageDataUrlFrom(backgroundElement.attributes.bgImageData, warnings),
        leftMarginPt: finiteAttribute(backgroundElement.attributes, ["bgImageLeftMargin"], 0, 720),
        topMarginPt: finiteAttribute(backgroundElement.attributes, ["bgImageUpMargin"], 0, 720),
        rightMarginPt: finiteAttribute(backgroundElement.attributes, ["bgImageRigtMargin"], 0, 720),
        bottomMarginPt: finiteAttribute(backgroundElement.attributes, ["bgImageBottomMargin"], 0, 720)
      }
    : undefined;
  const pages: UdfPreviewPage[] = [{ blocks: [] }];
  for (const element of getXmlChildren(elements)) {
    if (element.name === "header" || element.name === "footer") continue;
    if (element.name === "page-break") {
      pages.push({ blocks: [] });
      pages[pages.length - 1]!.blocks.push(
        ...parseBlocks(element, pool, warnings, defaultMarks, listState).filter(blockHasContent)
      );
      continue;
    }
    pages[pages.length - 1]!.blocks.push(...parseBlocks({ ...elements, children: [element] }, pool, warnings, defaultMarks, listState));
  }

  while (pages.length > 1 && pages.at(-1)!.blocks.length === 0) pages.pop();

  const pageGeometry = createPageGeometry(pageFormat, warnings);
  if (!pageFormatElement) {
    warnings.add("No pageFormat element was found; the preview uses an A4-shaped fallback canvas.");
  }
  if (pages.some((page) => hasUnknownAlignment(page.blocks))) {
    warnings.add("At least one Paragraph Alignment code is unknown and was left at the default left alignment.");
  }
  if (
    offsetUnit === "utf16" &&
    /[\u{10000}-\u{10FFFF}]/u.test(sourceTextPool)
  ) {
    warnings.add("UTF-16 offset compatibility mode is active while the text pool contains supplementary characters; verify the preview ranges.");
  }

  return {
    pages,
    header,
    footer,
    headerAttributes,
    footerAttributes,
    defaultMarks,
    pageFormat,
    ...(background ? { background } : {}),
    pageGeometry,
    offsetUnit,
    warnings: [...warnings]
  };
}

function blockHasContent(block: UdfPreviewBlock): boolean {
  if (block.type === "paragraph") {
    return block.runs.some((run) =>
      run.type === "image" || (run.type === "text" && run.text.trim().length > 0)
    );
  }
  return block.type !== "pageBreak";
}

function hasUnknownAlignment(blocks: UdfPreviewBlock[]): boolean {
  return blocks.some((block) => {
    if (block.type === "paragraph") return block.alignmentCode !== undefined && block.alignment === undefined;
    if (block.type === "table") return block.rows.some((row) => row.cells.some((cell) => hasUnknownAlignment(cell.blocks)));
    return false;
  });
}
