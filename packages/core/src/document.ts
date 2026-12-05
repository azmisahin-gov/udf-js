import type {
  CreateDocumentOptions,
  PageBreakBlock,
  ParagraphBlock,
  TextAlignment,
  TextMarks,
  TextRun,
  UdfDocument
} from "./model.js";

const A4_WIDTH_PT = 595.28;
const A4_HEIGHT_PT = 841.89;

export function createDocument(options: CreateDocumentOptions = {}): UdfDocument {
  const page = options.page ?? {};

  return {
    formatId: options.formatId ?? "1.8",
    page: {
      media: page.media ?? "A4",
      width: page.width ?? A4_WIDTH_PT,
      height: page.height ?? A4_HEIGHT_PT,
      unit: "pt",
      orientation: page.orientation ?? "portrait",
      ...(page.headerOffset !== undefined ? { headerOffset: page.headerOffset } : {}),
      ...(page.footerOffset !== undefined ? { footerOffset: page.footerOffset } : {}),
      margins: {
        top: page.margins?.top ?? 42.525,
        right: page.margins?.right ?? 42.525,
        bottom: page.margins?.bottom ?? 42.525,
        left: page.margins?.left ?? 42.525
      }
    },
    blocks: [],
    header: [],
    headerAttributes: {},
    footer: [],
    footerAttributes: {},
    styles: [],
    assets: [],
    extensions: []
  };
}

export function addParagraph(
  document: UdfDocument,
  text: string,
  options: {
    alignment?: TextAlignment;
    marks?: TextMarks;
    leftIndent?: number;
    rightIndent?: number;
    firstLineIndent?: number;
    lineSpacing?: number;
    spaceBefore?: number;
    spaceAfter?: number;
  } = {}
): ParagraphBlock {
  const run: TextRun = {
    type: "text",
    text,
    ...(options.marks ? { marks: { ...options.marks } } : {})
  };

  const paragraph: ParagraphBlock = {
    type: "paragraph",
    runs: [run],
    ...(options.alignment ? { alignment: options.alignment } : {}),
    ...(options.leftIndent !== undefined ? { leftIndent: options.leftIndent } : {}),
    ...(options.rightIndent !== undefined ? { rightIndent: options.rightIndent } : {}),
    ...(options.firstLineIndent !== undefined ? { firstLineIndent: options.firstLineIndent } : {}),
    ...(options.lineSpacing !== undefined ? { lineSpacing: options.lineSpacing } : {}),
    ...(options.spaceBefore !== undefined ? { spaceBefore: options.spaceBefore } : {}),
    ...(options.spaceAfter !== undefined ? { spaceAfter: options.spaceAfter } : {})
  };

  document.blocks.push(paragraph);
  return paragraph;
}

export function addPageBreak(document: UdfDocument): PageBreakBlock {
  const block: PageBreakBlock = { type: "pageBreak" };
  document.blocks.push(block);
  return block;
}
