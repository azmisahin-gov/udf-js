import type {
  DocumentBlock,
  ImageBlock,
  ParagraphBlock,
  TableBlock,
  TextMarks,
  UdfDocument
} from "@udf-js/core";

const DEFAULT_FONT_FAMILY = "Times New Roman";
const DEFAULT_FONT_SIZE = 11;
const DEFAULT_LINE_SPACING = 1.35;
const LIST_INDENT = 18;
const LIST_MARKER_GAP = 6;
const CELL_PAD_X = 5;
const CELL_PAD_Y = 4;
const TABLE_GAP = 6;
const DEFAULT_TAB = 36;
const PT_PER_PX = 0.75;

interface TextStyle {
  size: number;
  lineSize: number;
  bold: boolean;
  italic: boolean;
  family: string;
}

interface Token {
  text: string;
  width: number;
  style: TextStyle;
  space: boolean;
  start: number;
  end: number;
}

export interface ParagraphLine {
  start: number;
  end: number;
  height: number;
}

export interface ParagraphLayout {
  lines: ParagraphLine[];
  spaceBefore: number;
  spaceAfter: number;
}

let measurementContext: CanvasRenderingContext2D | null | undefined;

function context(): CanvasRenderingContext2D | null {
  if (measurementContext !== undefined) return measurementContext;
  measurementContext = typeof document === "undefined"
    ? null
    : document.createElement("canvas").getContext("2d");
  return measurementContext;
}

function measure(text: string, style: TextStyle): number {
  const ctx = context();
  if (!ctx) return text.length * style.size * 0.55;
  ctx.font = `${style.italic ? "italic " : ""}${style.bold ? "bold " : ""}${style.size}px ${JSON.stringify(style.family)}`;
  return ctx.measureText(text).width;
}

function styleOf(marks: TextMarks | undefined, family: string, size: number): TextStyle {
  const lineSize = marks?.fontSize && marks.fontSize > 0 ? marks.fontSize : size;
  const superscript = marks?.superscript === true;
  const subscript = marks?.subscript === true && !superscript;
  return {
    size: superscript || subscript ? lineSize * 0.65 : lineSize,
    lineSize,
    bold: marks?.bold === true,
    italic: marks?.italic === true,
    family: marks?.fontFamily ?? family
  };
}

export function paragraphTextLength(block: ParagraphBlock): number {
  return (block.runs ?? []).reduce(
    (sum, run) => sum + (run.type === "tab" ? 1 : run.text.length),
    0
  );
}

function splitToken(token: Token, maxWidth: number): [Token, Token | null] {
  let head = "";
  let headWidth = 0;
  let index = 0;
  for (const char of token.text) {
    const width = measure(char, token.style);
    if (head && headWidth + width > maxWidth) break;
    head += char;
    headWidth += width;
    index += char.length;
  }
  if (!head) {
    head = token.text.slice(0, 1);
    headWidth = measure(head, token.style);
    index = head.length;
  }
  const tailText = token.text.slice(index);
  return [
    { ...token, text: head, width: headWidth, start: token.start, end: token.start + head.length },
    tailText
      ? { ...token, text: tailText, width: measure(tailText, token.style), start: token.start + head.length, end: token.end }
      : null
  ];
}

export function layoutParagraphLines(
  block: ParagraphBlock,
  width: number,
  family = DEFAULT_FONT_FAMILY,
  size = DEFAULT_FONT_SIZE
): ParagraphLayout {
  const tokens: Token[] = [];
  let offset = 0;
  for (const run of block.runs ?? []) {
    if (run.type === "tab") {
      tokens.push({
        text: "\t",
        width: DEFAULT_TAB,
        style: styleOf(undefined, family, size),
        space: false,
        start: offset,
        end: offset + 1
      });
      offset += 1;
      continue;
    }
    const style = styleOf(run.marks, family, size);
    for (const part of (run.text ?? "").split(/(\s+)/)) {
      if (!part) continue;
      tokens.push({
        text: part,
        width: measure(part, style),
        style,
        space: /^\s+$/u.test(part),
        start: offset,
        end: offset + part.length
      });
      offset += part.length;
    }
  }

  const list = block.bulleted === true || block.numbered === true;
  const level = block.listLevel ?? 0;
  const baseIndent = (block.leftIndent ?? 0) + (list ? Math.max(0, level - 1) * LIST_INDENT : 0);
  let markerWidth = 0;
  if (list) {
    const firstText = block.runs?.find((run) => run.type === "text");
    const markerStyle = styleOf(firstText?.marks, family, size);
    markerWidth = measure(block.bulleted ? "•" : "1.", markerStyle) + LIST_MARKER_GAP;
  }

  const textWidth = Math.max(1, width - baseIndent - markerWidth - (block.rightIndent ?? 0));
  const firstWidth = Math.max(1, textWidth - (block.firstLineIndent ?? 0));
  const lineSpacing = block.lineSpacing ?? DEFAULT_LINE_SPACING;

  const lines: ParagraphLine[] = [];
  let lineStart = 0;
  let lineEnd = 0;
  let lineWidth = 0;
  let lineSize = 0;
  let available = firstWidth;
  let hasContent = false;

  const flush = (): void => {
    lines.push({
      start: lineStart,
      end: lineEnd,
      height: Math.max(lineSize || size, 1) * lineSpacing
    });
    lineStart = 0;
    lineEnd = 0;
    lineWidth = 0;
    lineSize = 0;
    available = textWidth;
    hasContent = false;
  };

  for (const token of tokens) {
    if (token.space) {
      if (!hasContent) continue;
      if (lineWidth + token.width > available) continue;
      lineWidth += token.width;
      continue;
    }

    if (hasContent && lineWidth + token.width > available) flush();

    let remaining: Token | null = token;
    while (remaining && remaining.width > available && lineWidth === 0) {
      const [head, tail] = splitToken(remaining, available);
      lineStart = head.start;
      lineEnd = head.end;
      lineSize = Math.max(lineSize, head.style.lineSize);
      hasContent = true;
      flush();
      remaining = tail;
    }
    if (!remaining) continue;
    if (!hasContent) lineStart = remaining.start;
    lineWidth += remaining.width;
    lineSize = Math.max(lineSize, remaining.style.lineSize);
    lineEnd = remaining.end;
    hasContent = true;
  }
  if (hasContent || lines.length === 0) {
    if (!hasContent) {
      lineStart = 0;
      lineEnd = offset;
      lineSize = size;
    }
    flush();
  }

  return {
    lines,
    spaceBefore: block.spaceBefore ?? 0,
    spaceAfter: block.spaceAfter ?? 0
  };
}

function paragraphHeight(block: ParagraphBlock, width: number, family: string, size: number): number {
  const layout = layoutParagraphLines(block, width, family, size);
  return layout.spaceBefore +
    layout.lines.reduce((sum, line) => sum + line.height, 0) +
    layout.spaceAfter;
}

function tableColumns(table: TableBlock, width: number): number[] {
  const rowColumns = table.rows.reduce(
    (max, row) => Math.max(max, row.cells.reduce((sum, cell) => sum + (cell.colSpan ?? 1), 0)),
    0
  );
  const count = Math.max(1, table.columnWidths?.length ?? 0, rowColumns);
  const raw = table.columnWidths?.length ? [...table.columnWidths] : [];
  while (raw.length < count) raw.push(raw[0] ?? 1);
  const total = raw.reduce((sum, value) => sum + value, 0);
  return total ? raw.map((value) => (value / total) * width) : Array(count).fill(width / count);
}

export function tableRowHeights(
  table: TableBlock,
  width: number,
  document: UdfDocument,
  family = DEFAULT_FONT_FAMILY,
  size = DEFAULT_FONT_SIZE
): number[] {
  if (!table.rows.length) return [];
  const columns = tableColumns(table, width);
  return table.rows.map((row) => {
    let rowHeight = row.height ?? 0;
    let column = 0;
    for (const cell of row.cells) {
      const span = cell.colSpan ?? 1;
      const cellWidth = Math.max(
        1,
        columns.slice(column, column + span).reduce((sum, value) => sum + value, 0) - CELL_PAD_X * 2
      );
      const contentHeight = cell.blocks.reduce(
        (sum, block) => sum + blockHeight(block, cellWidth, document, family, size),
        0
      );
      rowHeight = Math.max(rowHeight, contentHeight + CELL_PAD_Y * 2);
      column += span;
    }
    return Math.max(rowHeight, size * DEFAULT_LINE_SPACING + CELL_PAD_Y * 2);
  });
}

function tableHeight(table: TableBlock, width: number, document: UdfDocument, family: string, size: number): number {
  return tableRowHeights(table, width, document, family, size).reduce((sum, value) => sum + value, 0) +
    (table.rows.length ? TABLE_GAP : 0);
}

function rowSpanGroupEnd(table: TableBlock, start: number): number {
  let end = start;
  for (let row = start; row <= end && row < table.rows.length; row += 1) {
    for (const cell of table.rows[row]!.cells) {
      end = Math.max(end, row + (cell.rowSpan ?? 1) - 1);
    }
  }
  return Math.min(end, table.rows.length - 1);
}

function imageDimensions(data: Uint8Array): { width: number; height: number } | undefined {
  if (data.length >= 24 && data[0] === 0x89 && data[1] === 0x50) {
    const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
    return { width: view.getUint32(16), height: view.getUint32(20) };
  }
  if (data.length >= 10 && data[0] === 0x47 && data[1] === 0x49 && data[2] === 0x46) {
    const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
    return { width: view.getUint16(6, true), height: view.getUint16(8, true) };
  }
  if (data.length >= 26 && data[0] === 0x42 && data[1] === 0x4d) {
    const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
    return { width: view.getInt32(18, true), height: Math.abs(view.getInt32(22, true)) };
  }
  if (data.length >= 4 && data[0] === 0xff && data[1] === 0xd8) {
    let offset = 2;
    while (offset + 9 < data.length) {
      if (data[offset] !== 0xff) {
        offset += 1;
        continue;
      }
      const marker = data[offset + 1]!;
      if (marker >= 0xc0 && marker <= 0xc3) {
        const height = (data[offset + 5]! << 8) | data[offset + 6]!;
        const width = (data[offset + 7]! << 8) | data[offset + 8]!;
        return { width, height };
      }
      const length = (data[offset + 2]! << 8) | data[offset + 3]!;
      offset += 2 + Math.max(2, length);
    }
  }
  return undefined;
}

function imageHeight(block: ImageBlock, width: number, document: UdfDocument): number {
  const asset = document.assets.find((item) => item.id === block.assetId);
  const intrinsic = asset ? imageDimensions(asset.data) : undefined;
  let imageWidth = block.width;
  let imageHeightValue = block.height;
  if (imageWidth && !imageHeightValue) {
    imageHeightValue = intrinsic ? (imageWidth * intrinsic.height) / intrinsic.width : imageWidth * 0.75;
  }
  if (imageHeightValue && !imageWidth) {
    imageWidth = intrinsic ? (imageHeightValue * intrinsic.width) / intrinsic.height : imageHeightValue / 0.75;
  }
  if (!imageWidth && !imageHeightValue) {
    imageWidth = intrinsic ? intrinsic.width * PT_PER_PX : 120;
    imageHeightValue = intrinsic ? intrinsic.height * PT_PER_PX : 90;
  }
  if (imageWidth !== undefined && imageWidth > width) {
    imageHeightValue = ((imageHeightValue ?? 0) * width) / imageWidth;
  }
  return Math.max(1, imageHeightValue ?? 90);
}

export function blockHeight(
  block: DocumentBlock,
  width: number,
  document: UdfDocument,
  family = DEFAULT_FONT_FAMILY,
  size = DEFAULT_FONT_SIZE
): number {
  switch (block.type) {
    case "paragraph":
      return paragraphHeight(block, width, family, size);
    case "table":
      return tableHeight(block, width, document, family, size);
    case "image":
      return imageHeight(block, width, document);
    case "pageBreak":
      return 0;
  }
}

export function sectionHeight(
  blocks: DocumentBlock[],
  width: number,
  document: UdfDocument,
  family = DEFAULT_FONT_FAMILY,
  size = DEFAULT_FONT_SIZE
): number {
  return blocks.reduce((sum, block) => sum + blockHeight(block, width, document, family, size), 0);
}

/** Approximate the body height left after page margins, header and footer. */
function pageNumberHeight(attributes: UdfDocument["headerAttributes"]): number {
  if (!attributes["pageNumber-spec"]) return 0;
  const size = Number(attributes["pageNumber-fontSize"]);
  return (Number.isFinite(size) && size > 0 ? size : 10) * 1.35 + 4;
}

export function pageContentHeight(
  document: UdfDocument,
  width: number,
  height: number,
  family = DEFAULT_FONT_FAMILY,
  size = DEFAULT_FONT_SIZE
): number {
  const hasHeader = document.header.length > 0 || Boolean(document.headerAttributes["pageNumber-spec"]);
  const hasFooter = document.footer.length > 0 || Boolean(document.footerAttributes["pageNumber-spec"]);
  const header = hasHeader
    ? sectionHeight(document.header, width, document, family, size) +
      pageNumberHeight(document.headerAttributes) + 12
    : 0;
  const footer = hasFooter
    ? sectionHeight(document.footer, width, document, family, size) +
      pageNumberHeight(document.footerAttributes) + 14
    : 0;
  return Math.max(
    48,
    height - document.page.margins.top - document.page.margins.bottom - header - footer - 8
  );
}

export interface TableRange {
  start: number;
  end: number;
}

export interface PageSlice {
  block: DocumentBlock;
  index: number;
  /** Present when a table is split across pages; rows are [start, end). */
  tableRange?: TableRange;
  /** Present when a paragraph is split across pages; text offsets [start, end). */
  paragraphRange?: { start: number; end: number };
  paragraphFirst?: boolean;
  paragraphLast?: boolean;
}

/** Optional DOM-measured heights; fall back to canvas estimates when absent. */
export interface MeasuredHeights {
  block?: (index: number) => number | undefined;
  row?: (tableIndex: number, rowIndex: number) => number | undefined;
}

/** Splits blocks into pages at block boundaries and explicit page breaks. */
export function paginateBlocks(
  blocks: DocumentBlock[],
  contentHeight: number,
  width: number,
  document: UdfDocument,
  family = DEFAULT_FONT_FAMILY,
  size = DEFAULT_FONT_SIZE,
  measured?: MeasuredHeights
): PageSlice[][] {
  const pages: PageSlice[][] = [[]];
  let used = 0;
  const newPage = (): void => {
    pages.push([]);
    used = 0;
  };

  blocks.forEach((block, index) => {
    if (block.type === "pageBreak") {
      newPage();
      return;
    }

    if (block.type === "paragraph") {
      const layout = layoutParagraphLines(block, width, family, size);
      const total = layout.spaceBefore +
        layout.lines.reduce((sum, line) => sum + line.height, 0) +
        layout.spaceAfter;
      if (used + total <= contentHeight) {
        pages[pages.length - 1]!.push({ block, index });
        used += total;
        return;
      }

      let lineIndex = 0;
      let first = true;
      while (lineIndex < layout.lines.length) {
        const spaceBefore = first ? layout.spaceBefore : 0;
        if (used > 0 && used + spaceBefore + layout.lines[lineIndex]!.height > contentHeight) newPage();
        const available = contentHeight - used - (first ? layout.spaceBefore : 0);
        let endLine = lineIndex;
        let height = 0;
        while (endLine < layout.lines.length && height + layout.lines[endLine]!.height <= available) {
          height += layout.lines[endLine]!.height;
          endLine += 1;
        }
        if (endLine === lineIndex) {
          endLine = lineIndex + 1;
          height = layout.lines[lineIndex]!.height;
        }
        const last = endLine >= layout.lines.length;
        pages[pages.length - 1]!.push({
          block,
          index,
          paragraphRange: {
            start: first ? 0 : layout.lines[lineIndex]!.start,
            end: last ? paragraphTextLength(block) : layout.lines[endLine]!.start
          },
          paragraphFirst: first,
          paragraphLast: last
        });
        used += spaceBefore + height + (last ? layout.spaceAfter : 0);
        lineIndex = endLine;
        first = false;
        if (lineIndex < layout.lines.length) newPage();
      }
      return;
    }

    if (block.type === "table" && block.rows.length > 0) {
      const estimated = tableRowHeights(block, width, document, family, size);
      const heights = block.rows.map((_, rowIndex) => measured?.row?.(index, rowIndex) ?? estimated[rowIndex]!);
      let start = 0;
      while (start < block.rows.length) {
        const firstGroupEnd = rowSpanGroupEnd(block, start);
        const firstGroupHeight = heights.slice(start, firstGroupEnd + 1).reduce((sum, value) => sum + value, 0);
        if (used > 0 && used + firstGroupHeight + TABLE_GAP > contentHeight) newPage();

        let end = start;
        let pageUsed = used;
        while (end < block.rows.length) {
          const groupEnd = rowSpanGroupEnd(block, end);
          const groupHeight = heights.slice(end, groupEnd + 1).reduce((sum, value) => sum + value, 0);
          if (pageUsed > 0 && pageUsed + groupHeight > contentHeight) break;
          pageUsed += groupHeight;
          end = groupEnd + 1;
        }
        if (end === start) {
          end = rowSpanGroupEnd(block, start) + 1;
          pageUsed = used + heights.slice(start, end).reduce((sum, value) => sum + value, 0);
        }

        pages[pages.length - 1]!.push({ block, index, tableRange: { start, end } });
        used = pageUsed + (end >= block.rows.length ? TABLE_GAP : 0);
        start = end;
        if (start < block.rows.length) newPage();
      }
      return;
    }

    const height = measured?.block?.(index) ?? blockHeight(block, width, document, family, size);
    if (used > 0 && used + height > contentHeight) newPage();
    pages[pages.length - 1]!.push({ block, index });
    used += height;
  });

  return pages;
}
