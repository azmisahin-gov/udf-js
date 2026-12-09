import {
  createDocument,
  type DocumentAsset,
  type DocumentBlock,
  type PageBackground,
  type PageSectionAttributes,
  type ParagraphBlock,
  type ParagraphRun,
  type PreservedXmlExtension,
  type StyleDefinition,
  type TableBlock,
  type TableBorder,
  type TableBorderSet,
  type TableCell,
  type TableRow,
  type TabStop,
  type TextMarks,
  type UdfDocument
} from "@udf-js/core";
import { decodeBase64 } from "./base64.js";

const MAX_ASSET_BYTES = 96 * 1024 * 1024;
const ALIGNMENTS = new Set(["left", "center", "right", "justify"]);
const VERTICAL_ALIGNMENTS = new Set(["top", "middle", "bottom"]);
const BORDER_STYLES = new Set(["none", "solid", "dotted", "dashed", "double"]);
const BORDER_EDGES = ["top", "right", "bottom", "left"] as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function finite(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

function nonNegative(value: unknown): number | undefined {
  const number = finite(value);
  return number !== undefined && number >= 0 ? number : undefined;
}

function positive(value: unknown): number | undefined {
  const number = finite(value);
  return number !== undefined && number > 0 ? number : undefined;
}

function integer(value: unknown, minimum: number, maximum: number): number | undefined {
  const number = finite(value);
  return number !== undefined && Number.isInteger(number) && number >= minimum && number <= maximum
    ? number
    : undefined;
}

function stringRecord(value: unknown): PageSectionAttributes {
  if (!isRecord(value)) return {};
  const result: Record<string, string> = {};
  for (const [key, entry] of Object.entries(value)) {
    if (typeof entry === "string" || typeof entry === "number" || typeof entry === "boolean") {
      result[key] = String(entry);
    }
  }
  return result;
}

function normalizeMarks(value: unknown): TextMarks | undefined {
  if (!isRecord(value)) return undefined;
  const marks: TextMarks = {};
  for (const flag of ["bold", "italic", "underline", "strikethrough", "subscript", "superscript"] as const) {
    if (typeof value[flag] === "boolean") marks[flag] = value[flag];
  }
  if (typeof value.fontFamily === "string") marks.fontFamily = value.fontFamily;
  const fontSize = positive(value.fontSize);
  if (fontSize !== undefined) marks.fontSize = fontSize;
  if (typeof value.color === "string") marks.color = value.color;
  if (typeof value.background === "string") marks.background = value.background;
  return Object.keys(marks).length > 0 ? marks : undefined;
}

function normalizeRun(value: unknown): ParagraphRun | undefined {
  if (!isRecord(value)) return undefined;
  if (value.type === "tab") return { type: "tab", text: "\t" };
  if (value.type !== undefined && value.type !== "text") return undefined;
  if (typeof value.text !== "string") return undefined;
  const marks = normalizeMarks(value.marks);
  return { type: "text", text: value.text, ...(marks ? { marks } : {}) };
}

function normalizeTabStops(value: unknown): TabStop[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const stops = value.flatMap((entry) => {
    if (!isRecord(entry)) return [];
    const position = nonNegative(entry.position);
    const alignmentCode = integer(entry.alignmentCode, 0, 9);
    const leaderCode = integer(entry.leaderCode, 0, 9);
    if (position === undefined || alignmentCode === undefined || leaderCode === undefined) return [];
    return [{ position, alignmentCode, leaderCode }];
  });
  return stops.length > 0 ? stops : undefined;
}

function normalizeParagraph(value: Record<string, unknown>): ParagraphBlock {
  const runs = Array.isArray(value.runs)
    ? value.runs.flatMap((run) => {
        const normalized = normalizeRun(run);
        return normalized ? [normalized] : [];
      })
    : [];
  const paragraph: ParagraphBlock = { type: "paragraph", runs };
  if (typeof value.alignment === "string" && ALIGNMENTS.has(value.alignment)) {
    paragraph.alignment = value.alignment as ParagraphBlock["alignment"];
  }
  for (const key of ["leftIndent", "rightIndent", "firstLineIndent", "lineSpacing", "spaceBefore", "spaceAfter"] as const) {
    const number = finite(value[key]);
    if (number !== undefined) paragraph[key] = number;
  }
  const tabStops = normalizeTabStops(value.tabStops);
  if (tabStops) paragraph.tabStops = tabStops;
  if (value.bulleted === true) paragraph.bulleted = true;
  if (value.numbered === true) paragraph.numbered = true;
  if (typeof value.bulletType === "string") paragraph.bulletType = value.bulletType;
  if (typeof value.numberType === "string") paragraph.numberType = value.numberType;
  const listLevel = integer(value.listLevel, 0, 100);
  if (listLevel !== undefined) paragraph.listLevel = listLevel;
  const listId = integer(value.listId, 0, Number.MAX_SAFE_INTEGER);
  if (listId !== undefined) paragraph.listId = listId;
  return paragraph;
}

function normalizeBorder(value: unknown): TableBorder | undefined {
  if (!isRecord(value)) return undefined;
  const width = nonNegative(value.width);
  const style = typeof value.style === "string" && BORDER_STYLES.has(value.style)
    ? value.style as TableBorder["style"]
    : undefined;
  if (width === undefined || style === undefined) return undefined;
  const border: TableBorder = { width, style };
  if (typeof value.color === "string") border.color = value.color;
  if (Array.isArray(value.edges)) {
    const edges = value.edges.filter((edge): edge is (typeof BORDER_EDGES)[number] =>
      typeof edge === "string" && (BORDER_EDGES as readonly string[]).includes(edge)
    );
    if (edges.length > 0) border.edges = edges;
  }
  return border;
}

function normalizeBorderSet(value: unknown): TableBorderSet | undefined {
  if (!isRecord(value)) return undefined;
  const result: TableBorderSet = {};
  for (const edge of BORDER_EDGES) {
    const border = normalizeBorder(value[edge]);
    if (border) {
      const { edges: _edges, ...edgeBorder } = border;
      result[edge] = edgeBorder;
    }
  }
  return Object.keys(result).length > 0 ? result : undefined;
}

function normalizeCell(value: unknown, depth: number): TableCell | undefined {
  if (!isRecord(value)) return undefined;
  let blocks: DocumentBlock[] = [];
  if (Array.isArray(value.blocks)) {
    blocks = value.blocks.flatMap((block) => {
      const normalized = normalizeBlock(block, depth + 1);
      return normalized ? [normalized] : [];
    });
    if (blocks.length !== value.blocks.length) return undefined;
  }
  const cell: TableCell = { blocks };
  const colSpan = integer(value.colSpan, 1, 100);
  if (colSpan !== undefined && colSpan > 1) cell.colSpan = colSpan;
  const rowSpan = integer(value.rowSpan, 1, 100);
  if (rowSpan !== undefined && rowSpan > 1) cell.rowSpan = rowSpan;
  if (typeof value.verticalAlign === "string" && VERTICAL_ALIGNMENTS.has(value.verticalAlign)) {
    cell.verticalAlign = value.verticalAlign as TableCell["verticalAlign"];
  }
  if (typeof value.backgroundColor === "string") cell.backgroundColor = value.backgroundColor;
  const border = normalizeBorder(value.border);
  if (border) cell.border = border;
  const borders = normalizeBorderSet(value.borders);
  if (borders) cell.borders = borders;
  return cell;
}

function normalizeRow(value: unknown, depth: number): TableRow | undefined {
  if (!isRecord(value) || !Array.isArray(value.cells)) return undefined;
  const cells = value.cells.flatMap((cell) => {
    const normalized = normalizeCell(cell, depth + 1);
    return normalized ? [normalized] : [];
  });
  if (cells.length === 0 || cells.length !== value.cells.length) return undefined;
  const row: TableRow = { cells };
  const height = nonNegative(value.height);
  if (height !== undefined) row.height = height;
  return row;
}

function normalizeTable(value: Record<string, unknown>, depth: number): TableBlock | undefined {
  if (!Array.isArray(value.rows)) return undefined;
  const rows = value.rows.flatMap((row) => {
    const normalized = normalizeRow(row, depth + 1);
    return normalized ? [normalized] : [];
  });
  if (rows.length === 0 || rows.length !== value.rows.length) return undefined;
  const table: TableBlock = { type: "table", rows };
  if (typeof value.name === "string") table.name = value.name;
  if (Array.isArray(value.columnWidths)) {
    const widths = value.columnWidths.flatMap((width) => {
      const normalized = positive(width);
      return normalized !== undefined ? [normalized] : [];
    });
    if (widths.length > 0) table.columnWidths = widths;
  }
  const border = normalizeBorder(value.border);
  if (border) table.border = border;
  return table;
}

function normalizeBlock(value: unknown, depth: number): DocumentBlock | undefined {
  if (depth > 64 || !isRecord(value)) return undefined;
  switch (value.type) {
    case "paragraph":
      return normalizeParagraph(value);
    case "table":
      return normalizeTable(value, depth);
    case "image": {
      if (typeof value.assetId !== "string" || value.assetId.length === 0) return undefined;
      const image: DocumentBlock = { type: "image", assetId: value.assetId };
      if (typeof value.alt === "string") image.alt = value.alt;
      const width = positive(value.width);
      if (width !== undefined) image.width = width;
      const height = positive(value.height);
      if (height !== undefined) image.height = height;
      return image;
    }
    case "pageBreak":
      return { type: "pageBreak" };
    default:
      return undefined;
  }
}

function normalizeAsset(value: unknown): DocumentAsset | undefined {
  if (!isRecord(value) || typeof value.id !== "string" || value.id.length === 0) return undefined;
  if (typeof value.mediaType !== "string" || value.mediaType.length === 0) return undefined;
  let data: Uint8Array | undefined;
  if (value.data instanceof Uint8Array) data = new Uint8Array(value.data);
  else if (typeof value.data === "string") {
    if (value.data.length > MAX_ASSET_BYTES * 1.4) return undefined;
    try {
      data = decodeBase64(value.data);
    } catch {
      return undefined;
    }
  } else if (Array.isArray(value.data)) {
    data = new Uint8Array(value.data.map((byte) => (typeof byte === "number" ? byte & 0xff : 0)));
  }
  if (!data || data.length === 0 || data.length > MAX_ASSET_BYTES) return undefined;
  const asset: DocumentAsset = { id: value.id, mediaType: value.mediaType, data };
  if (typeof value.fileName === "string") asset.fileName = value.fileName;
  return asset;
}

function normalizeStyle(value: unknown): StyleDefinition | undefined {
  if (!isRecord(value) || typeof value.name !== "string" || value.name.length === 0) return undefined;
  const style: StyleDefinition = { name: value.name };
  for (const flag of ["bold", "italic", "underline", "strikethrough", "subscript", "superscript"] as const) {
    if (typeof value[flag] === "boolean") style[flag] = value[flag];
  }
  if (typeof value.fontFamily === "string") style.fontFamily = value.fontFamily;
  const fontSize = positive(value.fontSize);
  if (fontSize !== undefined) style.fontSize = fontSize;
  for (const key of ["color", "background", "description", "fontAttributeKey"] as const) {
    if (typeof value[key] === "string") style[key] = value[key];
  }
  return style;
}

function normalizeBackground(value: unknown): PageBackground | undefined {
  if (!isRecord(value) || typeof value.assetId !== "string" || value.assetId.length === 0) return undefined;
  const background: PageBackground = { assetId: value.assetId };
  for (const key of ["leftMargin", "topMargin", "rightMargin", "bottomMargin"] as const) {
    const number = nonNegative(value[key]);
    if (number !== undefined) background[key] = number;
  }
  return background;
}

function normalizeExtension(value: unknown): PreservedXmlExtension | undefined {
  if (!isRecord(value) || typeof value.xml !== "string") return undefined;
  return { xml: value.xml, ...(typeof value.location === "string" ? { location: value.location } : {}) };
}

/** True when a value looks like a normalized UDF document rather than a handoff envelope. */
export function isDocumentLike(value: unknown): value is Record<string, unknown> {
  return isRecord(value) && Array.isArray(value.blocks);
}

/**
 * Rebuilds a safe, complete document from untrusted or older data. Missing
 * optional collections are filled with defaults; malformed blocks are dropped
 * instead of crashing the editor.
 */
export function normalizeDocumentModel(value: unknown): UdfDocument | undefined {
  if (!isDocumentLike(value)) return undefined;
  const base = createDocument();
  const page = isRecord(value.page) ? value.page : {};
  const margins = isRecord(page.margins) ? page.margins : {};
  const sourceBlocks = value.blocks as unknown[];
  const headerOffset = nonNegative(page.headerOffset);
  const footerOffset = nonNegative(page.footerOffset);

  const normalizeBlockList = (blocks: unknown): DocumentBlock[] | undefined => {
    if (!Array.isArray(blocks)) return [];
    const normalized = blocks.flatMap((block) => {
      const candidate = normalizeBlock(block, 0);
      return candidate ? [candidate] : [];
    });
    // Dropping a block would silently lose user content; reject the payload instead.
    return normalized.length === blocks.length ? normalized : undefined;
  };

  const blocks = normalizeBlockList(sourceBlocks);
  const header = normalizeBlockList(value.header);
  const footer = normalizeBlockList(value.footer);
  if (!blocks || !header || !footer) return undefined;

  const document: UdfDocument = {
    formatId: typeof value.formatId === "string" && value.formatId.trim() ? value.formatId.trim() : base.formatId,
    page: {
      media: typeof page.media === "string" && page.media.trim() ? page.media.trim() : base.page.media,
      width: positive(page.width) ?? base.page.width,
      height: positive(page.height) ?? base.page.height,
      unit: "pt",
      orientation: page.orientation === "landscape" ? "landscape" : "portrait",
      margins: {
        top: nonNegative(margins.top) ?? base.page.margins.top,
        right: nonNegative(margins.right) ?? base.page.margins.right,
        bottom: nonNegative(margins.bottom) ?? base.page.margins.bottom,
        left: nonNegative(margins.left) ?? base.page.margins.left
      },
      ...(headerOffset !== undefined ? { headerOffset } : {}),
      ...(footerOffset !== undefined ? { footerOffset } : {})
    },
    blocks,
    header,
    headerAttributes: stringRecord(value.headerAttributes),
    footer,
    footerAttributes: stringRecord(value.footerAttributes),
    styles: Array.isArray(value.styles)
      ? value.styles.flatMap((style) => {
          const normalized = normalizeStyle(style);
          return normalized ? [normalized] : [];
        })
      : [],
    assets: Array.isArray(value.assets)
      ? value.assets.flatMap((asset) => {
          const normalized = normalizeAsset(asset);
          return normalized ? [normalized] : [];
        })
      : [],
    extensions: Array.isArray(value.extensions)
      ? value.extensions.flatMap((extension) => {
          const normalized = normalizeExtension(extension);
          return normalized ? [normalized] : [];
        })
      : []
  };

  const background = normalizeBackground(value.background);
  if (background) document.background = background;
  return document;
}
