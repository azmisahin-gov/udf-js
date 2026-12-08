import {
  AlignmentType,
  BorderStyle,
  Document,
  Footer,
  Header,
  HeightRule,
  ImageRun,
  LineRuleType,
  PageBreak,
  PageNumber,
  PageOrientation,
  Packer,
  Paragraph,
  Tab,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
  type IBorderOptions,
  type IIndentAttributesProperties,
  type ITableBordersOptions
} from "docx";
import type {
  DocumentBlock,
  DocumentAsset,
  ImageBlock,
  ParagraphBlock,
  ParagraphRun,
  TableBlock,
  TableBorder,
  TableCell as UdfTableCell,
  TextMarks,
  UdfDocument
} from "@udf-js/core";

export interface WriteDocxOptions {
  title?: string;
  subject?: string;
  creator?: string;
  defaultFontFamily?: string;
  defaultFontSize?: number;
}

interface ListState {
  counters: Map<string, number>;
  lastKey: string | null;
}

interface DocxContext {
  document: UdfDocument;
  contentWidthPt: number;
  defaultFont: string;
  defaultSize: number;
  lists: ListState;
}

const TWIPS_PER_PT = 20;
const PX_PER_PT = 96 / 72;
const NAMED_COLORS: Record<string, string> = {
  black: "000000",
  white: "FFFFFF",
  red: "FF0000",
  green: "008000",
  blue: "0000FF",
  gray: "808080",
  grey: "808080",
  yellow: "FFFF00",
  navy: "000080",
  teal: "008080",
  maroon: "800000",
  purple: "800080",
  silver: "C0C0C0"
};

function ptToTwip(value: number): number {
  return Math.round(value * TWIPS_PER_PT);
}

function ptToPx(value: number): number {
  return Math.max(1, Math.round(value * PX_PER_PT));
}

function colorToHex(value: string | undefined): string | undefined {
  if (!value) return undefined;
  const trimmed = value.trim();
  if (/^-?\d+$/u.test(trimmed)) {
    const numeric = Number(trimmed) >>> 0;
    return [(numeric >>> 16) & 0xff, (numeric >>> 8) & 0xff, numeric & 0xff]
      .map((part) => part.toString(16).padStart(2, "0"))
      .join("")
      .toUpperCase();
  }
  const named = NAMED_COLORS[trimmed.toLowerCase()];
  if (named) return named;
  const rgb = /^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})/iu.exec(trimmed);
  if (rgb) {
    return [rgb[1]!, rgb[2]!, rgb[3]!]
      .map((part) => Number(part).toString(16).padStart(2, "0"))
      .join("")
      .toUpperCase();
  }
  let hex = trimmed.replace(/^#/u, "");
  if (hex.length === 3) hex = hex.split("").map((part) => part + part).join("");
  if (hex.length === 8) hex = hex.slice(0, 6);
  return hex.length === 6 ? hex.toUpperCase() : undefined;
}

function alignmentOf(value: string | undefined): (typeof AlignmentType)[keyof typeof AlignmentType] | undefined {
  switch (value) {
    case "center": return AlignmentType.CENTER;
    case "right": return AlignmentType.RIGHT;
    case "justify": return AlignmentType.JUSTIFIED;
    case "left": return AlignmentType.LEFT;
    default: return undefined;
  }
}

function borderStyleOf(value: TableBorder["style"]): (typeof BorderStyle)[keyof typeof BorderStyle] {
  switch (value) {
    case "none": return BorderStyle.NONE;
    case "dashed": return BorderStyle.DASHED;
    case "dotted": return BorderStyle.DOTTED;
    case "double": return BorderStyle.DOUBLE;
    default: return BorderStyle.SINGLE;
  }
}

function borderOptions(border: TableBorder): IBorderOptions {
  return {
    style: borderStyleOf(border.style),
    size: Math.max(2, Math.round(border.width * 8)),
    color: colorToHex(border.color) ?? "4A5568"
  };
}

const NO_BORDER: IBorderOptions = { style: BorderStyle.NONE, size: 0, color: "auto" };

function tableBorders(border: TableBorder | undefined): ITableBordersOptions {
  if (!border || border.style === "none") {
    return {
      top: NO_BORDER,
      bottom: NO_BORDER,
      left: NO_BORDER,
      right: NO_BORDER,
      insideHorizontal: NO_BORDER,
      insideVertical: NO_BORDER
    };
  }
  const spec = borderOptions(border);
  const edges = border.edges ?? ["top", "right", "bottom", "left"];
  return {
    top: edges.includes("top") ? spec : NO_BORDER,
    bottom: edges.includes("bottom") ? spec : NO_BORDER,
    left: edges.includes("left") ? spec : NO_BORDER,
    right: edges.includes("right") ? spec : NO_BORDER,
    insideHorizontal: spec,
    insideVertical: spec
  };
}

function cellBorders(cell: UdfTableCell, table: TableBlock): ITableBordersOptions | undefined {
  const specific = cell.borders;
  if (!specific) return cell.border ? tableBorders(cell.border) : undefined;
  return {
    top: specific.top ? borderOptions({ ...specific.top, edges: ["top"] }) : NO_BORDER,
    bottom: specific.bottom ? borderOptions({ ...specific.bottom, edges: ["bottom"] }) : NO_BORDER,
    left: specific.left ? borderOptions({ ...specific.left, edges: ["left"] }) : NO_BORDER,
    right: specific.right ? borderOptions({ ...specific.right, edges: ["right"] }) : NO_BORDER
  };
}

function verticalAlignOf(value: string | undefined): "top" | "center" | "bottom" | undefined {
  if (value === "middle") return "center";
  if (value === "bottom") return "bottom";
  if (value === "top") return "top";
  return undefined;
}

function imageInfo(data: Uint8Array): { type: "png" | "jpg" | "gif" | "bmp"; width: number; height: number } | undefined {
  if (data.length >= 24 && data[0] === 0x89 && data[1] === 0x50) {
    const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
    return { type: "png", width: view.getUint32(16), height: view.getUint32(20) };
  }
  if (data.length >= 3 && data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff) {
    let offset = 2;
    while (offset + 9 < data.length) {
      if (data[offset] !== 0xff) {
        offset += 1;
        continue;
      }
      const marker = data[offset + 1]!;
      if (marker >= 0xc0 && marker <= 0xc3) {
        return {
          type: "jpg",
          width: (data[offset + 7]! << 8) | data[offset + 8]!,
          height: (data[offset + 5]! << 8) | data[offset + 6]!
        };
      }
      const length = (data[offset + 2]! << 8) | data[offset + 3]!;
      offset += 2 + Math.max(2, length);
    }
    return undefined;
  }
  if (data.length >= 10 && data[0] === 0x47 && data[1] === 0x49 && data[2] === 0x46) {
    const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
    return { type: "gif", width: view.getUint16(6, true), height: view.getUint16(8, true) };
  }
  if (data.length >= 26 && data[0] === 0x42 && data[1] === 0x4d) {
    const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
    return {
      type: "bmp",
      width: view.getInt32(18, true),
      height: Math.abs(view.getInt32(22, true))
    };
  }
  return undefined;
}

function listMarker(block: ParagraphBlock, context: DocxContext): TextRun | null {
  const bulleted = block.bulleted === true;
  const numbered = block.numbered === true;
  if (!bulleted && !numbered) {
    context.lists.lastKey = null;
    return null;
  }
  const key = `${block.listId ?? "anon"}:${block.listLevel ?? 0}:${numbered ? "n" : "b"}`;
  if (numbered && context.lists.lastKey !== key) context.lists.counters.set(key, 0);
  context.lists.lastKey = key;
  let marker = "•";
  if (numbered) {
    const next = (context.lists.counters.get(key) ?? 0) + 1;
    context.lists.counters.set(key, next);
    const type = block.numberType ?? "";
    marker = type.includes("ROMAN") ? `${toRoman(next)}.` : type.includes("ALPHA") ? `${toAlpha(next)}.` : `${next}.`;
  } else if (block.bulletType?.includes("SQUARE")) {
    marker = "▪";
  } else if (block.bulletType?.includes("CIRCLE")) {
    marker = "○";
  }
  const first = block.runs?.find((run) => run.type === "text");
  return new TextRun({
    children: [marker, new Tab()],
    font: first?.marks?.fontFamily ?? context.defaultFont,
    size: Math.round((first?.marks?.fontSize ?? context.defaultSize) * 2)
  });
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

function textRun(run: Extract<ParagraphRun, { type: "text" }>, context: DocxContext): TextRun {
  const marks: TextMarks = run.marks ?? {};
  return new TextRun({
    text: run.text.replace(/\r?\n/gu, " "),
    bold: marks.bold || undefined,
    italics: marks.italic || undefined,
    underline: marks.underline ? {} : undefined,
    strike: marks.strikethrough || undefined,
    subScript: marks.subscript || undefined,
    superScript: marks.superscript || undefined,
    color: colorToHex(marks.color),
    shading: marks.background ? { fill: colorToHex(marks.background)! } : undefined,
    font: marks.fontFamily ?? context.defaultFont,
    size: Math.round((marks.fontSize ?? context.defaultSize) * 2)
  });
}

function paragraphToDocx(block: ParagraphBlock, context: DocxContext): Paragraph {
  const children: TextRun[] = [];
  const marker = listMarker(block, context);
  if (marker) children.push(marker);
  for (const run of block.runs ?? []) {
    if (run.type === "tab") {
      children.push(new TextRun({ children: [new Tab()] }));
    } else if (run.text) {
      children.push(textRun(run, context));
    }
  }

  const indent: IIndentAttributesProperties = {
    ...(block.leftIndent ? { left: ptToTwip(block.leftIndent) } : {}),
    ...(block.rightIndent ? { right: ptToTwip(block.rightIndent) } : {}),
    ...(block.firstLineIndent !== undefined
      ? block.firstLineIndent >= 0
        ? { firstLine: ptToTwip(block.firstLineIndent) }
        : { hanging: ptToTwip(-block.firstLineIndent) }
      : {})
  };

  return new Paragraph({
    alignment: alignmentOf(block.alignment),
    indent: Object.keys(indent).length ? indent : undefined,
    spacing: {
      before: block.spaceBefore ? ptToTwip(block.spaceBefore) : undefined,
      after: block.spaceAfter ? ptToTwip(block.spaceAfter) : undefined,
      line: Math.round(240 * (block.lineSpacing ?? 1.35)),
      lineRule: LineRuleType.AUTO
    },
    children
  });
}

function imageToDocx(block: ImageBlock, context: DocxContext): Paragraph {
  const asset: DocumentAsset | undefined = context.document.assets.find((item) => item.id === block.assetId);
  if (!asset) {
    return new Paragraph({ children: [new TextRun({ text: block.alt ?? "[Görsel]", italics: true })] });
  }
  const info = imageInfo(asset.data);
  if (!info) {
    return new Paragraph({ children: [new TextRun({ text: block.alt ?? "[Görsel]", italics: true })] });
  }

  let widthPt = block.width;
  let heightPt = block.height;
  if (widthPt && !heightPt) heightPt = (widthPt * info.height) / info.width;
  if (heightPt && !widthPt) widthPt = (heightPt * info.width) / info.height;
  if (!widthPt && !heightPt) {
    widthPt = info.width * 0.75;
    heightPt = info.height * 0.75;
  }
  if (widthPt && widthPt > context.contentWidthPt) {
    heightPt = ((heightPt ?? 0) * context.contentWidthPt) / widthPt;
    widthPt = context.contentWidthPt;
  }

  return new Paragraph({
    alignment: AlignmentType.CENTER,
    children: [
      new ImageRun({
        type: info.type,
        data: asset.data,
        transformation: {
          width: ptToPx(widthPt ?? 120),
          height: ptToPx(heightPt ?? 90)
        },
        altText: {
          name: block.alt ?? "Görsel",
          description: block.alt ?? "",
          title: block.alt ?? ""
        }
      })
    ]
  });
}

function tableToDocx(block: TableBlock, context: DocxContext): Table {
  const rows = block.rows.map((row) => new TableRow({
    height: row.height ? { value: ptToTwip(row.height), rule: HeightRule.ATLEAST } : undefined,
    children: row.cells.map((cell) => {
      const cellContext: DocxContext = {
        ...context,
        lists: { counters: new Map(context.lists.counters), lastKey: context.lists.lastKey }
      };
      return new TableCell({
        children: cell.blocks.flatMap((nested) => blockToDocx(nested, cellContext)),
        columnSpan: cell.colSpan,
        rowSpan: cell.rowSpan,
        shading: cell.backgroundColor ? { fill: colorToHex(cell.backgroundColor)! } : undefined,
        verticalAlign: verticalAlignOf(cell.verticalAlign),
        borders: cellBorders(cell, block),
        margins: { top: 80, bottom: 80, left: 100, right: 100 }
      });
    })
  }));

  return new Table({
    rows,
    width: { size: 100, type: WidthType.PERCENTAGE },
    columnWidths: block.columnWidths?.map(ptToTwip),
    borders: tableBorders(block.border),
    margins: { top: 80, bottom: 80, left: 100, right: 100 }
  });
}

function blockToDocx(block: DocumentBlock, context: DocxContext): Array<Paragraph | Table> {
  switch (block.type) {
    case "paragraph": return [paragraphToDocx(block, context)];
    case "table": return [tableToDocx(block, context)];
    case "image": return [imageToDocx(block, context)];
    case "pageBreak": return [new Paragraph({ children: [new PageBreak()] })];
  }
}

function pageStartNumber(document: UdfDocument): number {
  const raw = document.footerAttributes["pageNumber-pageStartNumStr"] ?? document.headerAttributes["pageNumber-pageStartNumStr"];
  const parsed = Number.parseInt(raw ?? "", 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 1;
}

function pageNumberParagraph(attributes: Record<string, string>): Paragraph | undefined {
  if (!attributes["pageNumber-spec"]) return undefined;
  const bits = Number(/(\d+)(?:\.\d+)?\s*$/u.exec(attributes["pageNumber-spec"])?.[1] ?? 0);
  const before = attributes["pageNumber-foreStr"] ?? "";
  const after = attributes["pageNumber-afterStr"] ?? "";
  const separator = attributes["pageNumber-seperator"] ?? "/";
  const font = attributes["pageNumber-fontFace"] ?? "Arial";
  const size = Math.round((Number(attributes["pageNumber-fontSize"]) || 10) * 2);
  const color = colorToHex(attributes["pageNumber-color"]);
  const bold = /^(?:true|1)$/iu.test(attributes["pageNumber-fontBold"] ?? "");
  const italics = /^(?:true|1)$/iu.test(attributes["pageNumber-fontItalic"] ?? "");
  const underline = /^(?:true|1)$/iu.test(attributes["pageNumber-fontUnderline"] ?? "");
  const alignment = bits & 64 ? AlignmentType.RIGHT : bits & 32 ? AlignmentType.CENTER : AlignmentType.LEFT;

  const children = [
    new TextRun({ text: before, font, size, color, bold, italics, underline: underline ? {} : undefined }),
    new TextRun({ children: [PageNumber.CURRENT], font, size, color, bold, italics, underline: underline ? {} : undefined })
  ];
  if (bits & 2048) {
    children.push(new TextRun({ text: separator, font, size, color, bold, italics }));
    children.push(new TextRun({ children: [PageNumber.TOTAL_PAGES], font, size, color, bold, italics }));
  }
  if (after) children.push(new TextRun({ text: after, font, size, color, bold, italics }));

  return new Paragraph({ alignment, children });
}

function sectionChildren(
  blocks: DocumentBlock[],
  attributes: Record<string, string>,
  context: DocxContext
): Array<Paragraph | Table> {
  const children = blocks.flatMap((block) => blockToDocx(block, context));
  const pageNumber = pageNumberParagraph(attributes);
  if (pageNumber) children.push(pageNumber);
  return children;
}

export async function writeDocx(document: UdfDocument, options: WriteDocxOptions = {}): Promise<Uint8Array> {
  const landscape = document.page.orientation === "landscape";
  const pageWidthPt = landscape ? document.page.height : document.page.width;
  const pageHeightPt = landscape ? document.page.width : document.page.height;
  const defaultFont = options.defaultFontFamily ?? "Times New Roman";
  const defaultSize = options.defaultFontSize ?? 11;
  const contentWidthPt = pageWidthPt - document.page.margins.left - document.page.margins.right;

  const bodyContext: DocxContext = {
    document,
    contentWidthPt,
    defaultFont,
    defaultSize,
    lists: { counters: new Map(), lastKey: null }
  };
  const body = document.blocks.flatMap((block) => blockToDocx(block, bodyContext));

  const headerContext: DocxContext = {
    ...bodyContext,
    lists: { counters: new Map(), lastKey: null }
  };
  const footerContext: DocxContext = {
    ...bodyContext,
    lists: { counters: new Map(), lastKey: null }
  };
  const header = sectionChildren(document.header, document.headerAttributes, headerContext);
  const footer = sectionChildren(document.footer, document.footerAttributes, footerContext);

  const doc = new Document({
    creator: options.creator ?? "UDF-JS",
    title: options.title,
    description: options.subject,
    sections: [{
      properties: {
        page: {
          size: {
            width: ptToTwip(pageWidthPt),
            height: ptToTwip(pageHeightPt),
            orientation: landscape ? PageOrientation.LANDSCAPE : PageOrientation.PORTRAIT
          },
          margin: {
            top: ptToTwip(document.page.margins.top),
            right: ptToTwip(document.page.margins.right),
            bottom: ptToTwip(document.page.margins.bottom),
            left: ptToTwip(document.page.margins.left),
            header: ptToTwip(document.page.headerOffset ?? 20),
            footer: ptToTwip(document.page.footerOffset ?? 35.4)
          },
          pageNumbers: { start: pageStartNumber(document) }
        }
      },
      headers: header.length ? { default: new Header({ children: header }) } : undefined,
      footers: footer.length ? { default: new Footer({ children: footer }) } : undefined,
      children: body
    }]
  });

  const blob = await Packer.toBlob(doc);
  return new Uint8Array(await blob.arrayBuffer());
}
