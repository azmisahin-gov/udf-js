import fontkit from "@pdf-lib/fontkit";
import { PDFDocument, rgb, type PDFFont, type PDFImage, type PDFPage, type RGB } from "pdf-lib";
import type {
  DocumentBlock,
  ImageBlock,
  PageSectionAttributes,
  ParagraphBlock,
  ParagraphRun,
  TableBlock,
  TableBorder,
  TableBorderEdge,
  TableCell,
  TextAlignment,
  TextMarks,
  UdfDocument
} from "@udf-js/core";
import type { PdfFontSet } from "./fonts.js";

export interface PdfPageSlice {
  blockIndex: number;
  paragraphRange?: { start: number; end: number };
  paragraphFirst?: boolean;
  paragraphLast?: boolean;
  tableRange?: { start: number; end: number };
}

/** Optional forced page plan from the editor; keeps PDF page boundaries aligned. */
export interface PdfPagePlan {
  slices: PdfPageSlice[];
}

export interface WritePdfOptions {
  fonts: PdfFontSet;
  title?: string;
  author?: string;
  subject?: string;
  keywords?: string[];
  defaultFontFamily?: string;
  defaultFontSize?: number;
  defaultLineSpacing?: number;
  defaultColor?: string;
  pages?: PdfPagePlan[];
}

interface FontFamily {
  regular: PDFFont;
  bold: PDFFont;
  italic: PDFFont;
  boldItalic: PDFFont;
}

interface Fonts {
  serif: FontFamily;
  sans: FontFamily;
  fallback: PDFFont | null;
}

interface ResolvedOptions {
  defaultFontFamily: string;
  defaultFontSize: number;
  defaultLineSpacing: number;
  defaultColor: string;
}

interface RunStyle {
  font: PDFFont;
  size: number;
  color: RGB;
  background?: RGB;
  underline: boolean;
  strike: boolean;
  rise: number;
  /** Font size before super/subscript scaling; used for line height. */
  lineSize: number;
}

interface Token {
  kind: "word" | "space" | "tab";
  text: string;
  width: number;
  style: RunStyle;
}

interface LaidToken extends Token {
  drawWidth: number;
}

interface Line {
  tokens: LaidToken[];
  width: number;
  height: number;
  maxSize: number;
  areaLeft: number;
  areaRight: number;
  available: number;
  hardBreak: boolean;
  alignment: TextAlignment;
}

type Op =
  | { kind: "text"; x: number; y: number; text: string; font: PDFFont; size: number; color: RGB }
  | { kind: "rect"; x: number; y: number; width: number; height: number; color?: RGB; borderColor?: RGB; borderWidth?: number; dashArray?: number[] }
  | { kind: "line"; x1: number; y1: number; x2: number; y2: number; thickness: number; color: RGB; dashArray?: number[] }
  | { kind: "image"; x: number; y: number; width: number; height: number; image: PDFImage };

interface LayoutContext {
  doc: UdfDocument;
  fonts: Fonts;
  options: ResolvedOptions;
  imageCache: Map<string, PDFImage | null>;
  ops: Op[];
  left: number;
  width: number;
  y: number;
  top: number;
  bottom: number;
  paginate: boolean;
  bodyTop: number;
  bodyBottom: number;
  pageIndex: number;
  boundsForPage: (pageIndex: number) => { top: number; bottom: number };
  addPage: () => Op[];
  tableGap: number;
  numberCounters: Map<string, number>;
  lastListKey: string | null;
  totalPages: number;
}

interface Surface {
  pdf: PDFDocument;
  pages: PDFPage[];
  ops: Op[][];
}

const PAD_X = 5;
const PAD_Y = 4;
const LIST_INDENT = 18;
const LIST_MARKER_GAP = 6;
const DEFAULT_TAB = 36;
const PT_PER_PX = 0.75;

const fontCharCache = new WeakMap<PDFFont, Set<number>>();

function characterSet(font: PDFFont): Set<number> {
  let set = fontCharCache.get(font);
  if (!set) {
    set = new Set(font.getCharacterSet());
    fontCharCache.set(font, set);
  }
  return set;
}

interface TextSegment {
  text: string;
  font: PDFFont;
}

function segmentText(text: string, primary: PDFFont, fallback: PDFFont | null): TextSegment[] {
  const primarySet = characterSet(primary);
  const fallbackSet = fallback ? characterSet(fallback) : null;
  const segments: TextSegment[] = [];
  let current: PDFFont | null = null;
  let buffer = "";

  const flush = () => {
    if (!buffer) return;
    segments.push({ text: buffer, font: current! });
    buffer = "";
  };

  for (const raw of text.replace(/\r\n?/g, "\n").replace(/\u00a0/g, " ")) {
    let char = raw === "\n" ? " " : raw;
    const codePoint = char.codePointAt(0)!;
    if (codePoint === 0x200b || codePoint === 0xfeff) continue;
    let font = primary;
    if (!primarySet.has(codePoint)) {
      if (fallbackSet?.has(codePoint)) font = fallback!;
      else char = "?";
    }
    if (font !== current && buffer) flush();
    current = font;
    buffer += char;
  }
  flush();
  return segments;
}

const NAMED_COLORS: Record<string, RGB> = {
  black: rgb(0, 0, 0),
  white: rgb(1, 1, 1),
  red: rgb(1, 0, 0),
  green: rgb(0, 128 / 255, 0),
  blue: rgb(0, 0, 1),
  gray: rgb(128 / 255, 128 / 255, 128 / 255),
  grey: rgb(128 / 255, 128 / 255, 128 / 255),
  yellow: rgb(1, 1, 0),
  navy: rgb(0, 0, 128 / 255),
  teal: rgb(0, 128 / 255, 128 / 255),
  maroon: rgb(128 / 255, 0, 0),
  purple: rgb(128 / 255, 0, 128 / 255),
  silver: rgb(192 / 255, 192 / 255, 192 / 255)
};

export function hexToRgb(value: string | undefined): RGB | undefined {
  if (value === undefined) return undefined;
  const trimmed = value.trim();
  if (/^-?\d+$/.test(trimmed)) {
    const numeric = Number(trimmed) >>> 0;
    return rgb(((numeric >>> 16) & 0xff) / 255, ((numeric >>> 8) & 0xff) / 255, (numeric & 0xff) / 255);
  }
  const named = NAMED_COLORS[trimmed.toLowerCase()];
  if (named) return named;
  const rgba = /^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})(?:\s*,\s*(?:0|1|0?\.\d+))?\s*\)$/iu.exec(trimmed);
  if (rgba) {
    return rgb(Number(rgba[1]) / 255, Number(rgba[2]) / 255, Number(rgba[3]) / 255);
  }
  let hex = trimmed.startsWith("#") ? trimmed.slice(1) : trimmed;
  if (hex.length === 3) hex = hex.split("").map((part) => part + part).join("");
  if (hex.length === 8) hex = hex.slice(2);
  if (hex.length !== 6) return undefined;
  const numeric = Number.parseInt(hex, 16);
  if (Number.isNaN(numeric)) return undefined;
  return rgb(((numeric >>> 16) & 0xff) / 255, ((numeric >>> 8) & 0xff) / 255, (numeric & 0xff) / 255);
}

function familyKind(name: string | undefined): "serif" | "sans" {
  if (!name) return "serif";
  const normalized = name.toLowerCase();
  if (/(mono|courier|consolas)/.test(normalized)) return "sans";
  if (/(arial|calibri|verdana|tahoma|helvetica|sans)/.test(normalized)) return "sans";
  return "serif";
}

function resolveStyle(marks: TextMarks | undefined, fonts: Fonts, options: ResolvedOptions): RunStyle {
  const family = familyKind(marks?.fontFamily ?? options.defaultFontFamily);
  const bold = marks?.bold === true;
  const italic = marks?.italic === true;
  const faces = fonts[family];
  const font = bold ? (italic ? faces.boldItalic : faces.bold) : italic ? faces.italic : faces.regular;
  const lineSize = marks?.fontSize && marks.fontSize > 0 ? marks.fontSize : options.defaultFontSize;
  const superscript = marks?.superscript === true;
  const subscript = marks?.subscript === true && !superscript;
  const size = superscript || subscript ? lineSize * 0.65 : lineSize;
  const rise = superscript ? lineSize * 0.33 : subscript ? -lineSize * 0.2 : 0;
  return {
    font,
    size,
    color: hexToRgb(marks?.color) ?? hexToRgb(options.defaultColor)!,
    background: hexToRgb(marks?.background),
    underline: marks?.underline === true,
    strike: marks?.strikethrough === true,
    rise,
    lineSize
  };
}

function tokenize(block: ParagraphBlock, ctx: LayoutContext): Token[] {
  const tokens: Token[] = [];
  const fallbackStyle = resolveStyle(undefined, ctx.fonts, ctx.options);
  for (const run of block.runs ?? []) {
    if (run.type === "tab") {
      tokens.push({ kind: "tab", text: "\t", width: 0, style: fallbackStyle });
      continue;
    }
    const style = resolveStyle(run.marks, ctx.fonts, ctx.options);
    for (const segment of segmentText(run.text ?? "", style.font, ctx.fonts.fallback)) {
      const segmentStyle = segment.font === style.font ? style : { ...style, font: segment.font };
      for (const part of segment.text.split(/(\s+)/)) {
        if (!part) continue;
        const space = /^\s+$/.test(part);
        tokens.push({
          kind: space ? "space" : "word",
          text: part,
          width: segmentStyle.font.widthOfTextAtSize(part, segmentStyle.size),
          style: segmentStyle
        });
      }
    }
  }
  return tokens;
}

function splitToken(token: Token, maxWidth: number): [LaidToken, Token] {
  const chars = Array.from(token.text);
  let head = "";
  let headWidth = 0;
  let index = 0;
  for (; index < chars.length; index += 1) {
    const width = token.style.font.widthOfTextAtSize(chars[index], token.style.size);
    if (head && headWidth + width > maxWidth) break;
    head += chars[index];
    headWidth += width;
  }
  if (!head) {
    head = chars[0] ?? "";
    headWidth = token.style.font.widthOfTextAtSize(head, token.style.size);
    index = 1;
  }
  const tail = chars.slice(index).join("");
  return [
    { ...token, text: head, width: headWidth, drawWidth: headWidth },
    { ...token, text: tail, width: token.style.font.widthOfTextAtSize(tail, token.style.size) }
  ];
}

function tabWidth(currentWidth: number, stops: number[]): number {
  const nextStop = stops.filter((stop) => stop > currentWidth).sort((a, b) => a - b)[0];
  if (nextStop !== undefined) return nextStop - currentWidth;
  return Math.floor(currentWidth / DEFAULT_TAB + 1) * DEFAULT_TAB - currentWidth;
}

function buildLines(
  tokens: Token[],
  areaLeft: number,
  areaRight: number,
  firstIndent: number,
  lineSpacing: number,
  tabStops: number[],
  alignment: TextAlignment
): Line[] {
  const lines: Line[] = [];
  let current: LaidToken[] = [];
  let width = 0;
  let maxSize = 0;
  let firstLine = true;
  const lineLeft = () => areaLeft + (firstLine ? firstIndent : 0);
  const availableWidth = () => Math.max(1, areaRight - lineLeft());

  const emit = (hardBreak: boolean) => {
    while (current.length && current[current.length - 1].kind === "space") {
      width -= current[current.length - 1].drawWidth;
      current.pop();
    }
    if (!current.length) {
      firstLine = false;
      return;
    }
    lines.push({
      tokens: current,
      width,
      height: Math.max(maxSize, 1) * lineSpacing,
      maxSize,
      areaLeft: lineLeft(),
      areaRight,
      available: availableWidth(),
      hardBreak,
      alignment
    });
    current = [];
    width = 0;
    maxSize = 0;
    firstLine = false;
  };

  const pushWord = (token: Token) => {
    let remaining = token;
    while (remaining.width > availableWidth() && current.length === 0) {
      const [head, tail] = splitToken(remaining, availableWidth());
      current.push(head);
      width += head.drawWidth;
      maxSize = Math.max(maxSize, head.style.lineSize);
      emit(true);
      remaining = tail;
      if (!remaining.text) return;
    }
    current.push({ ...remaining, drawWidth: remaining.width });
    width += remaining.width;
    maxSize = Math.max(maxSize, remaining.style.lineSize);
  };

  for (const token of tokens) {
    if (token.kind === "space") {
      if (!current.length) continue;
      current.push({ ...token, drawWidth: token.width });
      width += token.width;
      continue;
    }
    if (token.kind === "tab") {
      const gap = tabWidth(width, tabStops);
      current.push({ ...token, drawWidth: gap });
      width += gap;
      continue;
    }
    if (width + token.width <= availableWidth() || current.length === 0) {
      pushWord(token);
    } else {
      emit(false);
      pushWord(token);
    }
  }
  emit(true);
  return lines;
}

function addLine(ctx: LayoutContext, x1: number, y1: number, x2: number, y2: number, thickness: number, color: RGB, dashArray?: number[]): void {
  ctx.ops.push({ kind: "line", x1, y1, x2, y2, thickness, color, ...(dashArray ? { dashArray } : {}) });
}

function addRect(
  ctx: LayoutContext,
  x: number,
  y: number,
  width: number,
  height: number,
  color: RGB | undefined,
  borderColor?: RGB,
  borderWidth?: number,
  dashArray?: number[]
): void {
  ctx.ops.push({
    kind: "rect",
    x,
    y,
    width,
    height,
    ...(color ? { color } : {}),
    ...(borderColor ? { borderColor } : {}),
    ...(borderWidth ? { borderWidth } : {}),
    ...(dashArray ? { dashArray } : {})
  });
}

function newPage(ctx: LayoutContext): void {
  if (!ctx.paginate) return;
  ctx.ops = ctx.addPage();
  ctx.pageIndex += 1;
  const bounds = ctx.boundsForPage(ctx.pageIndex);
  ctx.bodyTop = bounds.top;
  ctx.bodyBottom = bounds.bottom;
  ctx.top = bounds.top;
  ctx.bottom = bounds.bottom;
  ctx.y = bounds.top;
}

function ensureSpace(ctx: LayoutContext, height: number): void {
  if (!ctx.paginate) return;
  if (ctx.y - height < ctx.bottom && ctx.y < ctx.top - 0.01) newPage(ctx);
}

function drawLineTokens(line: Line, baseline: number, ctx: LayoutContext): void {
  let x: number;
  switch (line.alignment) {
    case "right":
      x = line.areaRight - line.width;
      break;
    case "center":
      x = line.areaLeft + (line.areaRight - line.areaLeft - line.width) / 2;
      break;
    default:
      x = line.areaLeft;
      break;
  }
  for (const token of line.tokens) {
    if (token.kind !== "space" && token.kind !== "tab") {
      const style = token.style;
      const y = baseline + style.rise;
      if (style.background) {
        addRect(ctx, x, y - style.size * 0.28, token.drawWidth, style.size * 1.15, style.background);
      }
      ctx.ops.push({ kind: "text", x, y, text: token.text, font: style.font, size: style.size, color: style.color });
      if (style.underline) {
        addLine(ctx, x, y - style.size * 0.12, x + token.drawWidth, y - style.size * 0.12, Math.max(0.5, style.size / 22), style.color);
      }
      if (style.strike) {
        addLine(ctx, x, y + style.size * 0.28, x + token.drawWidth, y + style.size * 0.28, Math.max(0.5, style.size / 22), style.color);
      }
    }
    x += token.drawWidth;
  }
}

function toRoman(value: number): string {
  const pairs: Array<[number, string]> = [
    [1000, "M"], [900, "CM"], [500, "D"], [400, "CD"], [100, "C"], [90, "XC"],
    [50, "L"], [40, "XL"], [10, "X"], [9, "IX"], [5, "V"], [4, "IV"], [1, "I"]
  ];
  let remaining = value;
  let result = "";
  for (const [amount, glyph] of pairs) {
    while (remaining >= amount) {
      result += glyph;
      remaining -= amount;
    }
  }
  return result;
}

function toAlpha(value: number): string {
  let remaining = value;
  let result = "";
  while (remaining > 0) {
    remaining -= 1;
    result = String.fromCharCode(65 + (remaining % 26)) + result;
    remaining = Math.floor(remaining / 26);
  }
  return result;
}

function listMarker(block: ParagraphBlock, ctx: LayoutContext): string | null {
  if (block.bulleted) {
    const type = block.bulletType ?? "";
    if (type.includes("SQUARE")) return "▪";
    if (type.includes("CIRCLE")) return "○";
    return "•";
  }
  if (!block.numbered) return null;
  const key = block.listId !== undefined ? `id:${block.listId}` : `level:${block.listLevel ?? 0}`;
  if (ctx.lastListKey !== key) ctx.numberCounters.set(key, 0);
  const next = (ctx.numberCounters.get(key) ?? 0) + 1;
  ctx.numberCounters.set(key, next);
  ctx.lastListKey = key;
  const type = block.numberType ?? "";
  if (type.includes("ROMAN")) return `${toRoman(next)}.`;
  if (type.includes("ALPHA")) return `${toAlpha(next)}.`;
  return `${next}.`;
}

function layoutParagraph(block: ParagraphBlock, ctx: LayoutContext): void {
  const tokens = tokenize(block, ctx);
  const isList = block.bulleted === true || block.numbered === true;
  const markerText = listMarker(block, ctx);
  if (!isList) ctx.lastListKey = null;

  const firstRun = block.runs?.find((run): run is Extract<ParagraphRun, { type: "text" }> => run.type === "text");
  const markerStyle = resolveStyle(firstRun?.marks, ctx.fonts, ctx.options);
  const markerSegments = markerText ? segmentText(markerText, markerStyle.font, ctx.fonts.fallback) : [];
  const markerWidth = markerSegments.length
    ? markerSegments.reduce((sum, segment) => sum + segment.font.widthOfTextAtSize(segment.text, markerStyle.size), 0) + LIST_MARKER_GAP
    : 0;

  const baseIndent = (block.leftIndent ?? 0) + (block.listLevel ?? 0) * LIST_INDENT;
  const areaLeft = ctx.left + baseIndent + markerWidth;
  const areaRight = ctx.left + ctx.width - (block.rightIndent ?? 0);
  const firstIndent = block.firstLineIndent ?? 0;
  const lineSpacing = block.lineSpacing ?? ctx.options.defaultLineSpacing;
  const tabStops = (block.tabStops ?? []).map((stop) => stop.position);

  const lines = buildLines(
    tokens,
    areaLeft,
    areaRight,
    firstIndent,
    lineSpacing,
    tabStops,
    block.alignment ?? "left"
  );

  if (!lines.length) {
    lines.push({
      tokens: [],
      width: 0,
      height: ctx.options.defaultFontSize * lineSpacing,
      maxSize: ctx.options.defaultFontSize,
      areaLeft: areaLeft + firstIndent,
      areaRight,
      available: Math.max(1, areaRight - areaLeft - firstIndent),
      hardBreak: true,
      alignment: block.alignment ?? "left"
    });
  }

  const justify = (block.alignment ?? "left") === "justify";
  lines.forEach((line, index) => {
    const isLast = index === lines.length - 1;
    if (!justify || isLast || line.hardBreak) return;
    const spaces = line.tokens.filter((token) => token.kind === "space");
    const extra = line.available - line.width;
    if (!spaces.length || extra <= 0) return;
    const addition = extra / spaces.length;
    for (const space of spaces) space.drawWidth += addition;
    line.width = line.available;
  });

  const spaceBefore = block.spaceBefore ?? 0;
  if (spaceBefore > 0 && ctx.y < ctx.top - 0.5) ctx.y -= spaceBefore;

  let markerDrawn = false;
  for (const line of lines) {
    ensureSpace(ctx, line.height);
    const baseline = ctx.y - line.maxSize * 0.8;
    if (markerSegments.length && !markerDrawn) {
      let markerX = ctx.left + baseIndent;
      for (const segment of markerSegments) {
        ctx.ops.push({
          kind: "text",
          x: markerX,
          y: baseline,
          text: segment.text,
          font: segment.font,
          size: markerStyle.size,
          color: markerStyle.color
        });
        markerX += segment.font.widthOfTextAtSize(segment.text, markerStyle.size);
      }
      markerDrawn = true;
    }
    drawLineTokens(line, baseline, ctx);
    ctx.y -= line.height;
  }

  const spaceAfter = block.spaceAfter ?? 0;
  if (spaceAfter > 0) ctx.y -= spaceAfter;
}

function columnWidths(table: TableBlock, width: number): number[] {
  const rowColumns = table.rows.reduce(
    (max, row) => Math.max(max, row.cells.reduce((sum, cell) => sum + (cell.colSpan ?? 1), 0)),
    0
  );
  const count = Math.max(1, table.columnWidths?.length ?? 0, rowColumns);
  const raw = table.columnWidths?.length ? [...table.columnWidths] : [];
  while (raw.length < count) raw.push(raw[0] ?? 1);
  const total = raw.reduce((sum, value) => sum + value, 0);
  if (!total) return Array(count).fill(width / count);
  return raw.map((value) => (value / total) * width);
}

interface GridCell {
  cell: TableCell;
  row: number;
  col: number;
  rowSpan: number;
  colSpan: number;
}

function buildGrid(table: TableBlock, columns: number): Array<Array<GridCell | null>> {
  const grid: Array<Array<GridCell | null>> = table.rows.map(() => Array<GridCell | null>(columns).fill(null));
  table.rows.forEach((row, rowIndex) => {
    let column = 0;
    for (const cell of row.cells) {
      while (column < columns && grid[rowIndex][column]) column += 1;
      if (column >= columns) break;
      const rowSpan = Math.max(1, Math.min(cell.rowSpan ?? 1, table.rows.length - rowIndex));
      const colSpan = Math.max(1, Math.min(cell.colSpan ?? 1, columns - column));
      const entry: GridCell = { cell, row: rowIndex, col: column, rowSpan, colSpan };
      for (let r = rowIndex; r < rowIndex + rowSpan; r += 1) {
        for (let c = column; c < column + colSpan; c += 1) grid[r][c] = entry;
      }
      column += colSpan;
    }
  });
  return grid;
}

function edgeBorder(cell: TableCell, table: TableBlock, edge: TableBorderEdge): TableBorder | undefined {
  const specific = cell.borders?.[edge];
  if (specific) return { ...specific, edges: [edge] };
  const shared = cell.border ?? table.border;
  if (!shared) return undefined;
  if (shared.edges && !shared.edges.includes(edge)) return undefined;
  return shared;
}

function drawBorder(ctx: LayoutContext, x1: number, y1: number, x2: number, y2: number, border: TableBorder | undefined): void {
  if (!border || border.style === "none" || border.width <= 0) return;
  const color = hexToRgb(border.color) ?? rgb(0.29, 0.33, 0.4);
  const width = border.width;
  if (border.style === "double") {
    const offset = Math.max(0.8, width);
    if (x1 === x2) {
      addLine(ctx, x1 - offset / 2, y1, x2 - offset / 2, y2, width / 2, color);
      addLine(ctx, x1 + offset / 2, y1, x2 + offset / 2, y2, width / 2, color);
    } else {
      addLine(ctx, x1, y1 - offset / 2, x2, y2 - offset / 2, width / 2, color);
      addLine(ctx, x1, y1 + offset / 2, x2, y2 + offset / 2, width / 2, color);
    }
    return;
  }
  const dashArray =
    border.style === "dashed" ? [width * 4, width * 3] : border.style === "dotted" ? [width, width * 2] : undefined;
  addLine(ctx, x1, y1, x2, y2, width, color, dashArray);
}

function measureBlocks(blocks: DocumentBlock[], width: number, parent: LayoutContext): number {
  if (!blocks.length) return 0;
  const ctx: LayoutContext = {
    ...parent,
    ops: [],
    left: 0,
    width: Math.max(1, width),
    y: 0,
    top: 0,
    bottom: -Infinity,
    paginate: false,
    bodyTop: 0,
    bodyBottom: -Infinity,
    addPage: () => [],
    numberCounters: new Map(parent.numberCounters),
    lastListKey: parent.lastListKey
  };
  layoutBlocks(blocks, ctx);
  return Math.max(0, -ctx.y);
}

function layoutTable(block: TableBlock, ctx: LayoutContext): void {
  if (!block.rows.length) return;
  const widths = columnWidths(block, ctx.width);
  const grid = buildGrid(block, widths.length);
  const heights = block.rows.map((row) => row.height ?? 0);
  const seen = new Set<GridCell>();

  for (const row of grid) {
    for (const entry of row) {
      if (!entry || seen.has(entry)) continue;
      seen.add(entry);
      const cellWidth = widths.slice(entry.col, entry.col + entry.colSpan).reduce((sum, value) => sum + value, 0);
      const contentHeight = measureBlocks(entry.cell.blocks, Math.max(1, cellWidth - PAD_X * 2), ctx) + PAD_Y * 2;
      const share = contentHeight / entry.rowSpan;
      for (let r = entry.row; r < entry.row + entry.rowSpan; r += 1) {
        heights[r] = Math.max(heights[r], share);
      }
    }
  }

  const minimumRowHeight = ctx.options.defaultFontSize * ctx.options.defaultLineSpacing + PAD_Y * 2;
  for (let index = 0; index < heights.length; index += 1) {
    heights[index] = Math.max(heights[index], minimumRowHeight);
  }

  const tableLeft = ctx.left;
  let rowTop = ctx.y;

  for (let rowIndex = 0; rowIndex < block.rows.length; rowIndex += 1) {
    ensureSpace(ctx, heights[rowIndex]);
    rowTop = ctx.y;

    const starting = new Map<string, GridCell>();
    for (const entry of grid[rowIndex]) {
      if (entry && entry.row === rowIndex) starting.set(`${entry.row}:${entry.col}`, entry);
    }

    for (const entry of starting.values()) {
      const cellX = tableLeft + widths.slice(0, entry.col).reduce((sum, value) => sum + value, 0);
      const cellWidth = widths.slice(entry.col, entry.col + entry.colSpan).reduce((sum, value) => sum + value, 0);
      const cellHeight = heights.slice(entry.row, entry.row + entry.rowSpan).reduce((sum, value) => sum + value, 0);
      const cellBottom = rowTop - cellHeight;
      const fill = hexToRgb(entry.cell.backgroundColor);
      if (fill) addRect(ctx, cellX, cellBottom, cellWidth, cellHeight, fill);

      drawBorder(ctx, cellX, rowTop, cellX + cellWidth, rowTop, edgeBorder(entry.cell, block, "top"));
      drawBorder(ctx, cellX + cellWidth, rowTop, cellX + cellWidth, cellBottom, edgeBorder(entry.cell, block, "right"));
      drawBorder(ctx, cellX, cellBottom, cellX + cellWidth, cellBottom, edgeBorder(entry.cell, block, "bottom"));
      drawBorder(ctx, cellX, rowTop, cellX, cellBottom, edgeBorder(entry.cell, block, "left"));
    }

    for (const entry of starting.values()) {
      const cellX = tableLeft + widths.slice(0, entry.col).reduce((sum, value) => sum + value, 0);
      const cellWidth = widths.slice(entry.col, entry.col + entry.colSpan).reduce((sum, value) => sum + value, 0);
      const cellHeight = heights.slice(entry.row, entry.row + entry.rowSpan).reduce((sum, value) => sum + value, 0);
      const cellBottom = rowTop - cellHeight;
      const innerWidth = Math.max(1, cellWidth - PAD_X * 2);
      const contentHeight = measureBlocks(entry.cell.blocks, innerWidth, ctx);
      let contentTop = rowTop - PAD_Y;
      if (entry.cell.verticalAlign === "middle") contentTop = rowTop - (cellHeight - contentHeight) / 2;
      else if (entry.cell.verticalAlign === "bottom") contentTop = cellBottom + PAD_Y + contentHeight;

      const cellCtx: LayoutContext = {
        ...ctx,
        left: cellX + PAD_X,
        width: innerWidth,
        y: contentTop,
        top: rowTop - PAD_Y,
        bottom: cellBottom + PAD_Y,
        paginate: false,
        numberCounters: new Map(ctx.numberCounters),
        lastListKey: ctx.lastListKey
      };
      layoutBlocks(entry.cell.blocks, cellCtx);
    }

    ctx.y = rowTop - heights[rowIndex];
  }

  ctx.y -= ctx.tableGap;
}

function isPng(data: Uint8Array): boolean {
  return data.length > 8 && data[0] === 0x89 && data[1] === 0x50 && data[2] === 0x4e && data[3] === 0x47;
}

function isJpeg(data: Uint8Array): boolean {
  return data.length > 3 && data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff;
}

function layoutImage(block: ImageBlock, ctx: LayoutContext): void {
  const image = ctx.imageCache.get(block.assetId);
  if (!image) {
    const style = resolveStyle(undefined, ctx.fonts, ctx.options);
    const segments = segmentText(block.alt ?? "[Görsel]", style.font, ctx.fonts.fallback);
    ensureSpace(ctx, style.lineSize * 1.4);
    let x = ctx.left;
    const baseline = ctx.y - style.lineSize * 0.8;
    for (const segment of segments) {
      ctx.ops.push({ kind: "text", x, y: baseline, text: segment.text, font: segment.font, size: style.size, color: style.color });
      x += segment.font.widthOfTextAtSize(segment.text, style.size);
    }
    ctx.y -= style.lineSize * 1.4;
    return;
  }

  let width = block.width;
  let height = block.height;
  if (width && !height) height = (width * image.height) / image.width;
  if (height && !width) width = (height * image.width) / image.height;
  if (!width && !height) {
    width = image.width * PT_PER_PX;
    height = image.height * PT_PER_PX;
  }
  if (!width || !height) return;

  if (width > ctx.width) {
    height *= ctx.width / width;
    width = ctx.width;
  }
  const pageHeight = ctx.top - ctx.bottom;
  if (height > pageHeight) {
    width *= pageHeight / height;
    height = pageHeight;
  }

  ensureSpace(ctx, height);
  ctx.ops.push({ kind: "image", x: ctx.left, y: ctx.y - height, width, height, image });
  ctx.y -= height;
}

function layoutBlocks(blocks: DocumentBlock[], ctx: LayoutContext): void {
  for (const block of blocks) {
    switch (block.type) {
      case "paragraph":
        layoutParagraph(block, ctx);
        break;
      case "pageBreak":
        newPage(ctx);
        break;
      case "table":
        layoutTable(block, ctx);
        break;
      case "image":
        layoutImage(block, ctx);
        break;
    }
  }
}

function pageNumberBits(attributes: PageSectionAttributes): number {
  const match = /(\d+)(?:\.\d+)?\s*$/u.exec(attributes["pageNumber-spec"] ?? "");
  return match ? Number(match[1]) : 0;
}

function pageNumberBlock(attributes: PageSectionAttributes, pageNumber: number, totalPages: number): ParagraphBlock | null {
  if (!attributes["pageNumber-spec"]) return null;
  const bits = pageNumberBits(attributes);
  const before = attributes["pageNumber-foreStr"] ?? "";
  const after = attributes["pageNumber-afterStr"] ?? "";
  const separator = attributes["pageNumber-seperator"] ?? "/";
  const text = bits & 2048
    ? `${before}${pageNumber}${separator}${totalPages}${after}`
    : `${before}${pageNumber}${after}`;
  if (!text) return null;
  const marks: TextMarks = {
    fontFamily: attributes["pageNumber-fontFace"] ?? "Arial",
    fontSize: Number(attributes["pageNumber-fontSize"]) || 10,
    bold: /^(?:true|1)$/iu.test(attributes["pageNumber-fontBold"] ?? ""),
    italic: /^(?:true|1)$/iu.test(attributes["pageNumber-fontItalic"] ?? ""),
    underline: /^(?:true|1)$/iu.test(attributes["pageNumber-fontUnderline"] ?? "")
  };
  const color = attributes["pageNumber-color"];
  if (color !== undefined) marks.color = color;
  const alignment: TextAlignment = bits & 64 ? "right" : bits & 32 ? "center" : "left";
  return { type: "paragraph", alignment, runs: [{ type: "text", text, marks }] };
}

function paragraphTextLength(block: ParagraphBlock): number {
  return (block.runs ?? []).reduce(
    (sum, run) => sum + (run.type === "tab" ? 1 : run.text.length),
    0
  );
}

function sliceRuns(runs: ParagraphRun[], start: number, end: number): ParagraphRun[] {
  const result: ParagraphRun[] = [];
  let offset = 0;
  for (const run of runs) {
    const length = run.type === "tab" ? 1 : run.text.length;
    const runStart = offset;
    const runEnd = offset + length;
    offset = runEnd;
    if (runEnd <= start || runStart >= end) continue;
    if (run.type === "tab") {
      result.push({ type: "tab", text: "\t" });
      continue;
    }
    const localStart = Math.max(0, start - runStart);
    const localEnd = Math.min(length, end - runStart);
    if (localEnd <= localStart) continue;
    const text = run.text.slice(localStart, localEnd);
    if (text) result.push({ ...run, text });
  }
  return result;
}

function pageStartNumber(document: UdfDocument): number {
  const raw = document.footerAttributes["pageNumber-pageStartNumStr"] ?? document.headerAttributes["pageNumber-pageStartNumStr"];
  const parsed = Number.parseInt(raw ?? "", 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 1;
}

function sectionBlocks(
  blocks: DocumentBlock[],
  attributes: PageSectionAttributes,
  pageNumber: number,
  totalPages: number
): DocumentBlock[] {
  const number = pageNumberBlock(attributes, pageNumber, totalPages);
  return number ? [...blocks, number] : [...blocks];
}

function positivePage(value: string | undefined): number | undefined {
  const parsed = Number.parseInt(value ?? "", 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : undefined;
}

function sectionApplies(attributes: PageSectionAttributes, pageIndex: number): boolean {
  const page = pageIndex + 1;
  const start = positivePage(attributes.startPage);
  const stop = positivePage(attributes.stopPage);
  if (stop === 1 && start === undefined) return page === 1;
  if (start === 2 && stop === undefined) return page >= 2;
  if (start !== undefined && page < start) return false;
  if (stop !== undefined && page > stop) return false;
  return true;
}

async function embedFonts(pdf: PDFDocument, set: PdfFontSet): Promise<Fonts> {
  pdf.registerFontkit(fontkit);
  const embed = (bytes: Uint8Array) => pdf.embedFont(bytes, { subset: true });
  const [serifRegular, serifBold, serifItalic, serifBoldItalic, sansRegular, sansBold, sansItalic, sansBoldItalic, fallback] =
    await Promise.all([
      embed(set.serifRegular),
      embed(set.serifBold),
      embed(set.serifItalic),
      embed(set.serifBoldItalic),
      embed(set.sansRegular),
      embed(set.sansBold),
      embed(set.sansItalic),
      embed(set.sansBoldItalic),
      set.fallback ? embed(set.fallback) : Promise.resolve(null)
    ]);
  return {
    serif: { regular: serifRegular, bold: serifBold, italic: serifItalic, boldItalic: serifBoldItalic },
    sans: { regular: sansRegular, bold: sansBold, italic: sansItalic, boldItalic: sansBoldItalic },
    fallback
  };
}

async function rasterizeToPng(data: Uint8Array, mediaType: string): Promise<Uint8Array | null> {
  if (typeof createImageBitmap !== "function") return null;
  try {
    const part = data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer;
    const bitmap = await createImageBitmap(new Blob([part], { type: mediaType || "application/octet-stream" }));
    const offscreen = typeof OffscreenCanvas === "function";
    const canvas: OffscreenCanvas | HTMLCanvasElement | null = offscreen
      ? new OffscreenCanvas(bitmap.width, bitmap.height)
      : typeof document !== "undefined"
        ? document.createElement("canvas")
        : null;
    if (!canvas) return null;
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const context = canvas.getContext("2d") as
      | CanvasRenderingContext2D
      | OffscreenCanvasRenderingContext2D
      | null;
    if (!context) return null;
    context.drawImage(bitmap, 0, 0);
    if (offscreen) {
      const blob = await (canvas as OffscreenCanvas).convertToBlob({ type: "image/png" });
      return new Uint8Array(await blob.arrayBuffer());
    }
    const blob = await new Promise<Blob | null>((resolve) =>
      (canvas as HTMLCanvasElement).toBlob(resolve, "image/png")
    );
    return blob ? new Uint8Array(await blob.arrayBuffer()) : null;
  } catch {
    return null;
  }
}

async function embedAssets(pdf: PDFDocument, document: UdfDocument): Promise<Map<string, PDFImage | null>> {
  const cache = new Map<string, PDFImage | null>();
  for (const asset of document.assets) {
    let image: PDFImage | null = null;
    try {
      if (asset.mediaType.includes("png") || isPng(asset.data)) {
        image = await pdf.embedPng(asset.data);
      } else if (/jpe?g/.test(asset.mediaType) || isJpeg(asset.data)) {
        image = await pdf.embedJpg(asset.data);
      } else {
        // pdf-lib has no GIF/BMP/WebP decoder. Browsers can rasterize them.
        const png = await rasterizeToPng(asset.data, asset.mediaType);
        if (png) image = await pdf.embedPng(png);
      }
    } catch {
      image = null;
    }
    cache.set(asset.id, image);
  }
  return cache;
}

function renderOps(
  surface: Surface,
  document: UdfDocument,
  imageCache: Map<string, PDFImage | null>,
  pageWidth: number,
  pageHeight: number
): void {
  const background = document.background;
  const backgroundImage = background ? imageCache.get(background.assetId) : undefined;
  surface.ops.forEach((ops, index) => {
    const page = surface.pages[index];
    if (!page) return;
    if (background && backgroundImage) {
      const left = background.leftMargin ?? 0;
      const top = background.topMargin ?? 0;
      const right = background.rightMargin ?? 0;
      const bottom = background.bottomMargin ?? 0;
      const width = Math.max(1, pageWidth - left - right);
      const height = Math.max(1, pageHeight - top - bottom);
      page.drawImage(backgroundImage, { x: left, y: pageHeight - top - height, width, height });
    }
    for (const op of ops) {
      switch (op.kind) {
        case "text":
          page.drawText(op.text, { x: op.x, y: op.y, size: op.size, font: op.font, color: op.color });
          break;
        case "rect":
          page.drawRectangle({
            x: op.x,
            y: op.y,
            width: op.width,
            height: op.height,
            ...(op.color ? { color: op.color } : {}),
            ...(op.borderColor ? { borderColor: op.borderColor } : {}),
            ...(op.borderWidth ? { borderWidth: op.borderWidth } : {}),
            ...(op.dashArray ? { borderDashArray: op.dashArray } : {})
          });
          break;
        case "line":
          page.drawLine({
            start: { x: op.x1, y: op.y1 },
            end: { x: op.x2, y: op.y2 },
            thickness: op.thickness,
            color: op.color,
            ...(op.dashArray ? { dashArray: op.dashArray } : {})
          });
          break;
        case "image":
          page.drawImage(op.image, { x: op.x, y: op.y, width: op.width, height: op.height });
          break;
      }
    }
  });
}

export async function writePdf(document: UdfDocument, options: WritePdfOptions): Promise<Uint8Array> {
  const resolved: ResolvedOptions = {
    defaultFontFamily: options.defaultFontFamily ?? "Times New Roman",
    defaultFontSize: options.defaultFontSize ?? 11,
    defaultLineSpacing: options.defaultLineSpacing ?? 1.35,
    defaultColor: options.defaultColor ?? "#202020"
  };

  const pdf = await PDFDocument.create();
  pdf.setCreator("UDF-JS");
  pdf.setProducer("UDF-JS PDF writer");
  if (options.title) pdf.setTitle(options.title);
  if (options.author) pdf.setAuthor(options.author);
  if (options.subject) pdf.setSubject(options.subject);
  if (options.keywords?.length) pdf.setKeywords(options.keywords);
  pdf.setCreationDate(new Date());

  const fonts = await embedFonts(pdf, options.fonts);
  const imageCache = await embedAssets(pdf, document);

  const landscape = document.page.orientation === "landscape";
  const pageWidth = landscape ? document.page.height : document.page.width;
  const pageHeight = landscape ? document.page.width : document.page.height;
  const margins = document.page.margins;
  const contentLeft = margins.left;
  const contentWidth = Math.max(1, pageWidth - margins.left - margins.right);

  const surface: Surface = { pdf, pages: [], ops: [] };
  const addPage = (): Op[] => {
    surface.pages.push(pdf.addPage([pageWidth, pageHeight]));
    const ops: Op[] = [];
    surface.ops.push(ops);
    return ops;
  };

  const baseContext: LayoutContext = {
    doc: document,
    fonts,
    options: resolved,
    imageCache,
    ops: [],
    left: contentLeft,
    width: contentWidth,
    y: 0,
    top: 0,
    bottom: 0,
    paginate: false,
    bodyTop: 0,
    bodyBottom: 0,
    pageIndex: 0,
    boundsForPage: () => ({ top: pageHeight - margins.top, bottom: margins.bottom }),
    addPage,
    tableGap: 6,
    numberCounters: new Map(),
    lastListKey: null,
    totalPages: 1
  };

  const headerTemplate = sectionBlocks(document.header, document.headerAttributes, 1, 1);
  const footerTemplate = sectionBlocks(document.footer, document.footerAttributes, 1, 1);
  const headerHeight = headerTemplate.length ? measureBlocks(headerTemplate, contentWidth, baseContext) : 0;
  const footerHeight = footerTemplate.length ? measureBlocks(footerTemplate, contentWidth, baseContext) : 0;

  const SECTION_GAP = 6;
  const headerTop = pageHeight - (document.page.headerOffset ?? 20);
  const footerBottom = document.page.footerOffset ?? 35.4;
  const hasHeader = document.header.length > 0 || Boolean(document.headerAttributes["pageNumber-spec"]);
  const hasFooter = document.footer.length > 0 || Boolean(document.footerAttributes["pageNumber-spec"]);

  const boundsForPage = (pageIndex: number): { top: number; bottom: number } => {
    let top = pageHeight - margins.top;
    let bottom = margins.bottom;
    if (hasHeader && sectionApplies(document.headerAttributes, pageIndex)) {
      top = Math.min(top, headerTop - headerHeight - SECTION_GAP);
    }
    if (hasFooter && sectionApplies(document.footerAttributes, pageIndex)) {
      bottom = Math.max(bottom, footerBottom + footerHeight + SECTION_GAP);
    }
    if (top - bottom < 40) {
      top = pageHeight - margins.top;
      bottom = margins.bottom;
    }
    return { top, bottom };
  };
  baseContext.boundsForPage = boundsForPage;

  if (options.pages?.length) {
    const plan = options.pages;
    for (let index = 0; index < plan.length; index += 1) {
      addPage();
      const bounds = boundsForPage(index);
      const pageContext: LayoutContext = {
        ...baseContext,
        ops: surface.ops[index]!,
        y: bounds.top,
        top: bounds.top,
        bottom: bounds.bottom,
        paginate: false,
        bodyTop: bounds.top,
        bodyBottom: bounds.bottom,
        pageIndex: index,
        boundsForPage
      };
      for (const slice of plan[index]!.slices) {
        const block = document.blocks[slice.blockIndex];
        if (!block) continue;
        let renderBlock: DocumentBlock = block;
        if (block.type === "paragraph" && slice.paragraphRange) {
          const first = slice.paragraphFirst ?? slice.paragraphRange.start === 0;
          const last = slice.paragraphLast ?? slice.paragraphRange.end >= paragraphTextLength(block);
          renderBlock = {
            ...block,
            runs: sliceRuns(block.runs, slice.paragraphRange.start, slice.paragraphRange.end),
            firstLineIndent: first ? block.firstLineIndent : 0,
            spaceBefore: first ? block.spaceBefore : undefined,
            spaceAfter: last ? block.spaceAfter : undefined
          };
        } else if (block.type === "table" && slice.tableRange) {
          renderBlock = { ...block, rows: block.rows.slice(slice.tableRange.start, slice.tableRange.end) };
        }
        pageContext.tableGap =
          block.type === "table" && slice.tableRange && slice.tableRange.end < block.rows.length ? 0 : 6;
        layoutBlocks([renderBlock], pageContext);
      }
    }
  } else {
    const firstBounds = boundsForPage(0);
    addPage();
    const bodyContext: LayoutContext = {
      ...baseContext,
      ops: surface.ops[0],
      y: firstBounds.top,
      top: firstBounds.top,
      bottom: firstBounds.bottom,
      paginate: true,
      bodyTop: firstBounds.top,
      bodyBottom: firstBounds.bottom,
      pageIndex: 0,
      boundsForPage
    };
    layoutBlocks(document.blocks, bodyContext);
  }

  const totalPages = surface.pages.length;
  const startNumber = pageStartNumber(document);

  for (let index = 0; index < totalPages; index += 1) {
    const pageNumber = startNumber + index;
    const ops = surface.ops[index];

    if (hasHeader && sectionApplies(document.headerAttributes, index)) {
      const blocks = sectionBlocks(document.header, document.headerAttributes, pageNumber, totalPages);
      const headerContext: LayoutContext = {
        ...baseContext,
        ops,
        y: headerTop,
        top: headerTop,
        bottom: headerTop - headerHeight,
        paginate: false,
        bodyTop: headerTop,
        bodyBottom: headerTop - headerHeight,
        pageIndex: index,
        boundsForPage
      };
      layoutBlocks(blocks, headerContext);
    }

    if (hasFooter && sectionApplies(document.footerAttributes, index)) {
      const blocks = sectionBlocks(document.footer, document.footerAttributes, pageNumber, totalPages);
      const footerContext: LayoutContext = {
        ...baseContext,
        ops,
        y: footerBottom + footerHeight,
        top: footerBottom + footerHeight,
        bottom: footerBottom,
        paginate: false,
        bodyTop: footerBottom + footerHeight,
        bodyBottom: footerBottom,
        pageIndex: index,
        boundsForPage
      };
      layoutBlocks(blocks, footerContext);
    }
  }

  renderOps(surface, document, imageCache, pageWidth, pageHeight);
  return pdf.save();
}
