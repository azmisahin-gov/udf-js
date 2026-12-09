import type {
  DocumentBlock,
  DocumentAsset,
  StyleDefinition,
  TableBorder,
  TableBorderEdge,
  TableBorderStyle,
  TextMarks,
  ParagraphBlock,
  ParagraphRun,
  UdfDocument
} from "@udf-js/core";
import { getXmlChild, getXmlChildren, type XmlElement, type XmlNode } from "@udf-js/xml";
import type { UdfReadResult } from "./index.js";
import {
  extractUdfPagePreview,
  udfColorToCss,
  type UdfPreviewBlock,
  type UdfPreviewImage,
  type UdfPreviewInline,
  type UdfPreviewMarks,
  type UdfPreviewParagraph,
  type UdfPreviewTable
} from "./page-preview.js";
import type { UdfOffsetUnit } from "./text-pool.js";

export type UdfConversionSeverity = "warning" | "error";

export interface UdfConversionIssue {
  code: string;
  severity: UdfConversionSeverity;
  path: string;
  message: string;
}

export interface UdfConversionOptions {
  /**
   * Explicitly allow creation of a normalized model when source features will
   * be omitted or approximated. Defaults to false.
   */
  allowLossy?: boolean;
  /** Offset interpretation passed to the preview extractor. */
  offsetUnit?: UdfOffsetUnit;
}

export interface UdfConversionResult {
  /** Absent by default when any issue indicates that source information is lost. */
  document?: UdfDocument;
  issues: UdfConversionIssue[];
  /** This adapter is intentionally never advertised as a lossless round trip. */
  lossless: false;
  requiresLossyApproval: boolean;
}

const MM_TO_PT = 72 / 25.4;
const MAX_IMAGE_BYTES = 96 * 1024 * 1024;
const BASE64_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

function base64ToBytes(value: string): Uint8Array {
  const clean = value.replace(/=+$/u, "");
  const output: number[] = [];
  let accumulator = 0;
  let bitCount = 0;

  for (const character of clean) {
    const digit = BASE64_ALPHABET.indexOf(character);
    if (digit < 0) throw new Error("Invalid base64 image payload.");
    accumulator = (accumulator << 6) | digit;
    bitCount += 6;
    if (bitCount >= 8) {
      bitCount -= 8;
      output.push((accumulator >>> bitCount) & 0xff);
    }
  }

  return new Uint8Array(output);
}

interface DecodedImageAsset {
  id: string;
  mediaType: string;
  data: Uint8Array;
}

function decodeImageAsset(
  dataUrl: string | undefined,
  assets: DocumentAsset[],
  issues: UdfConversionIssue[],
  path: string
): DecodedImageAsset | undefined {
  if (!dataUrl) {
    issues.push({
      code: "IMAGE_DATA_UNAVAILABLE",
      severity: "warning",
      path,
      message: "Görsel verisi çözümlenemedi; kaynak XML'de korunur ancak düzenlenebilir modele aktarılamaz."
    });
    return undefined;
  }

  const match = /^data:(image\/(?:png|jpeg|gif));base64,([A-Za-z0-9+/]+={0,2})$/u.exec(dataUrl);
  if (!match) {
    issues.push({
      code: "IMAGE_DATA_URI_UNSUPPORTED",
      severity: "warning",
      path,
      message: "Görselin veri URI biçimi desteklenmiyor; görsel kaynak dosyada korunur."
    });
    return undefined;
  }

  const payload = match[2]!;
  if (
    payload.length % 4 !== 0 ||
    !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/u.test(payload)
  ) {
    issues.push({
      code: "IMAGE_BASE64_INVALID",
      severity: "warning",
      path,
      message: "Görsel base64 verisi geçerli bir kodlama değil; görsel modele aktarılmadı."
    });
    return undefined;
  }

  if (payload.length > Math.ceil(MAX_IMAGE_BYTES / 3) * 4) {
    issues.push({
      code: "IMAGE_TOO_LARGE",
      severity: "warning",
      path,
      message: "Görsel " + Math.round(MAX_IMAGE_BYTES / (1024 * 1024)) + " MiB dönüştürme sınırını aşıyor; görsel kaynak dosyada korunur."
    });
    return undefined;
  }

  let bytes: Uint8Array;
  try {
    bytes = base64ToBytes(payload);
  } catch {
    issues.push({
      code: "IMAGE_BASE64_INVALID",
      severity: "warning",
      path,
      message: "Görsel base64 verisi geçersiz; görsel kaynak dosyada korunur."
    });
    return undefined;
  }

  const mediaType = match[1]!;
  const signatureMatches =
    (mediaType === "image/png" && bytes.length >= 8 &&
      bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47 &&
      bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a) ||
    (mediaType === "image/jpeg" && bytes.length >= 3 &&
      bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) ||
    (mediaType === "image/gif" && bytes.length >= 6 &&
      (String.fromCharCode(...bytes.subarray(0, 6)) === "GIF87a" ||
        String.fromCharCode(...bytes.subarray(0, 6)) === "GIF89a"));

  if (!signatureMatches) {
    issues.push({
      code: "IMAGE_SIGNATURE_MISMATCH",
      severity: "warning",
      path,
      message: "Görselin MIME türü ve ikili imzası eşleşmiyor; görsel modele aktarılmadı."
    });
    return undefined;
  }

  const id = "udf-image-" + (assets.length + 1);
  const extension = mediaType === "image/jpeg" ? "jpg" : mediaType.slice("image/".length);
  assets.push({ id, mediaType, data: bytes, fileName: id + "." + extension });
  return { id, mediaType, data: bytes };
}

function imageAsset(
  image: UdfPreviewImage,
  assets: DocumentAsset[],
  issues: UdfConversionIssue[],
  path: string
): DocumentBlock | undefined {
  const decoded = decodeImageAsset(image.dataUrl, assets, issues, path);
  if (!decoded) return undefined;
  return {
    type: "image",
    assetId: decoded.id,
    alt: image.alt,
    ...(image.widthPt !== undefined ? { width: image.widthPt } : {}),
    ...(image.heightPt !== undefined ? { height: image.heightPt } : {})
  };
}

function mapMarks(marks: UdfPreviewMarks, _issues: UdfConversionIssue[], _path: string): TextMarks | undefined {
  const result: TextMarks = {};
  if (marks.bold !== undefined) result.bold = marks.bold;
  if (marks.italic !== undefined) result.italic = marks.italic;
  if (marks.underline !== undefined) result.underline = marks.underline;
  if (marks.strikethrough !== undefined) result.strikethrough = marks.strikethrough;
  if (marks.subscript !== undefined) result.subscript = marks.subscript;
  if (marks.superscript !== undefined) result.superscript = marks.superscript;
  if (marks.fontFamily !== undefined) result.fontFamily = marks.fontFamily;
  if (marks.fontSizePt !== undefined) result.fontSize = marks.fontSizePt;
  if (marks.foreground !== undefined) result.color = marks.foreground;
  if (marks.background !== undefined) result.background = marks.background;
  return Object.keys(result).length > 0 ? result : undefined;
}

function paragraphListAttributes(paragraph: UdfPreviewParagraph): Partial<ParagraphBlock> {
  const attributes = paragraph.attributes;
  const bulleted = /^(true|1)$/iu.test(attributes.Bulleted ?? "");
  const numbered = /^(true|1)$/iu.test(attributes.Numbered ?? "");
  const level = Number(attributes.ListLevel);
  const listId = Number(attributes.ListId);
  return {
    ...(bulleted ? { bulleted: true } : {}),
    ...(numbered ? { numbered: true } : {}),
    ...(attributes.BulletType ? { bulletType: attributes.BulletType } : {}),
    ...(attributes.NumberType ? { numberType: attributes.NumberType } : {}),
    ...(Number.isSafeInteger(level) && level >= 0 ? { listLevel: level } : {}),
    ...(Number.isSafeInteger(listId) && listId >= 0 ? { listId } : {})
  };
}

function paragraphIndentAttributes(paragraph: UdfPreviewParagraph): Partial<ParagraphBlock> {
  const hanging = paragraph.hangingPt ?? 0;
  const leftIndent = (paragraph.leftIndentPt ?? 0) + hanging;
  const firstLineIndent = (paragraph.firstLineIndentPt ?? 0) - hanging;
  return {
    ...(leftIndent !== 0 ? { leftIndent } : {}),
    ...(paragraph.rightIndentPt !== undefined ? { rightIndent: paragraph.rightIndentPt } : {}),
    ...(firstLineIndent !== 0 ? { firstLineIndent } : {})
  };
}

function mapParagraph(
  paragraph: UdfPreviewParagraph,
  assets: DocumentAsset[],
  issues: UdfConversionIssue[],
  path: string
): DocumentBlock[] {
  const output: DocumentBlock[] = [];
  let textRuns: ParagraphRun[] = [];
  let hadImage = false;

  const flushText = (): void => {
    if (textRuns.length > 0) {
      output.push({
        type: "paragraph",
        runs: textRuns,
        ...(paragraph.alignment ? { alignment: paragraph.alignment } : {}),
        ...paragraphIndentAttributes(paragraph),
        ...(paragraph.lineSpacing !== undefined ? { lineSpacing: paragraph.lineSpacing } : {}),
        ...(paragraph.spaceBeforePt !== undefined ? { spaceBefore: paragraph.spaceBeforePt } : {}),
        ...(paragraph.spaceAfterPt !== undefined ? { spaceAfter: paragraph.spaceAfterPt } : {}),
        ...(paragraph.tabStops?.length ? { tabStops: paragraph.tabStops.map((stop) => ({
          position: stop.positionPt,
          alignmentCode: stop.alignmentCode,
          leaderCode: stop.leaderCode
        })) } : {}),
        ...paragraphListAttributes(paragraph)
      });
      textRuns = [];
    }
  };

  paragraph.runs.forEach((run: UdfPreviewInline, index) => {
    const runPath = path + ".runs[" + index + "]";
    if (run.type === "text") {
      const marks = mapMarks(run.marks, issues, runPath);
      textRuns.push({
        type: "text",
        text: run.text,
        ...(marks ? { marks } : {})
      });
      return;
    }

    if (run.type === "tab") {
      if (run.text === "\t") {
        textRuns.push({ type: "tab", text: "\t" });
      } else {
        issues.push({
          code: "TAB_CHARACTER_UNEXPECTED",
          severity: "warning",
          path: runPath,
          message: "Sekme düğümü tek bir sekme karakterine karşılık gelmiyor; içeriği metin olarak korunuyor."
        });
        textRuns.push({ type: "text", text: run.text });
      }
      return;
    }

    hadImage = true;
    flushText();
    const block = imageAsset(run, assets, issues, runPath);
    if (block) output.push(block);
  });

  flushText();

  if (!hadImage && output.length === 0) {
    output.push({
      type: "paragraph",
      runs: [],
      ...(paragraph.alignment ? { alignment: paragraph.alignment } : {}),
      ...paragraphIndentAttributes(paragraph),
      ...(paragraph.lineSpacing !== undefined ? { lineSpacing: paragraph.lineSpacing } : {}),
      ...(paragraph.spaceBeforePt !== undefined ? { spaceBefore: paragraph.spaceBeforePt } : {}),
      ...(paragraph.spaceAfterPt !== undefined ? { spaceAfter: paragraph.spaceAfterPt } : {}),
      ...(paragraph.tabStops?.length ? { tabStops: paragraph.tabStops.map((stop) => ({
        position: stop.positionPt,
        alignmentCode: stop.alignmentCode,
        leaderCode: stop.leaderCode
      })) } : {}),
      ...paragraphListAttributes(paragraph)
    });
  }

  if (hadImage && paragraph.runs.some((run) => run.type === "text" && run.text.length > 0)) {
    issues.push({
      code: "INLINE_IMAGE_SPLIT",
      severity: "warning",
      path,
      message: "Satır içi görseller blok görsellere ayrıldı; görselin metin içindeki tam konumu ve paragraf hizası korunamaz."
    });
  }

  return output;
}

function borderFromCssEdge(
  value: string | undefined,
  issues: UdfConversionIssue[],
  path: string
): Omit<import("@udf-js/core").TableBorder, "edges"> | undefined {
  if (!value) return undefined;
  const match = /^([0-9]+(?:\.[0-9]+)?)pt (none|solid|dotted|dashed|double) (.+)$/u.exec(value);
  if (!match) {
    issues.push({
      code: "TABLE_BORDER_PARSE_FAILED",
      severity: "warning",
      path,
      message: "Hücre kenarlığı biçimi çözümlenemedi; kaynak XML'de korunuyor."
    });
    return undefined;
  }
  return {
    width: Number(match[1]),
    style: match[2] as import("@udf-js/core").TableBorderStyle,
    color: match[3]
  };
}


function mapTable(
  table: UdfPreviewTable,
  assets: DocumentAsset[],
  issues: UdfConversionIssue[],
  path: string,
  mapBlocks: (blocks: UdfPreviewBlock[], path: string) => DocumentBlock[]
): DocumentBlock {
  const borderName = (table.attributes.border ?? "").toLowerCase();
  let tableBorder: TableBorder | undefined;
  if (borderName === "bordernone" || borderName === "none") {
    tableBorder = { width: 0, style: "none" };
  } else if (borderName === "bordercell") {
    const width = Number(table.attributes.borderWidth);
    const rawStyle = (table.attributes.borderStyle ?? "").replace(/^borderStyle-/iu, "").toLowerCase();
    const style: TableBorderStyle = ["none", "solid", "dotted", "dashed", "double"].includes(rawStyle)
      ? rawStyle as TableBorderStyle
      : "solid";
    const spec = Number(table.attributes.borderSpec);
    const edges: TableBorderEdge[] = [];
    if (Number.isFinite(spec)) {
      if (spec & 1) edges.push("top");
      if (spec & 2) edges.push("right");
      if (spec & 4) edges.push("bottom");
      if (spec & 8) edges.push("left");
    } else {
      edges.push("top", "right", "bottom", "left");
    }
    const color = udfColorToCss(table.attributes.borderColor);
    tableBorder = {
      width: Number.isFinite(width) && width >= 0 ? width : 0.5,
      style,
      ...(color ? { color } : {}),
      ...(edges.length ? { edges } : {})
    };
  }

  return {
    type: "table",
    ...(table.attributes.tableName ? { name: table.attributes.tableName } : {}),
    ...(table.columnWidthsPt?.length ? { columnWidths: table.columnWidthsPt } : {}),
    ...(tableBorder ? { border: tableBorder } : {}),
    rows: table.rows.map((row, rowIndex) => ({
      ...(row.heightPt !== undefined ? { height: row.heightPt } : {}),
      cells: row.cells.map((cell, cellIndex) => {
        const cellPath = path + ".rows[" + rowIndex + "].cells[" + cellIndex + "]";
        const borders = {
          top: borderFromCssEdge(cell.borderTop, issues, cellPath + ".borders.top"),
          right: borderFromCssEdge(cell.borderRight, issues, cellPath + ".borders.right"),
          bottom: borderFromCssEdge(cell.borderBottom, issues, cellPath + ".borders.bottom"),
          left: borderFromCssEdge(cell.borderLeft, issues, cellPath + ".borders.left")
        };
        const definedBorders = Object.fromEntries(Object.entries(borders).filter(([, value]) => value !== undefined));
        return {
          blocks: mapBlocks(cell.blocks, cellPath + ".blocks"),
          ...(cell.colSpan !== undefined ? { colSpan: cell.colSpan } : {}),
          ...(cell.rowSpan !== undefined ? { rowSpan: cell.rowSpan } : {}),
          ...(cell.verticalAlign ? { verticalAlign: cell.verticalAlign } : {}),
          ...(cell.backgroundColor ? { backgroundColor: cell.backgroundColor } : {}),
          ...(Object.keys(definedBorders).length ? { borders: definedBorders } : {})
        };
      })
    }))
  };
}


function mapBlocks(
  blocks: UdfPreviewBlock[],
  assets: DocumentAsset[],
  issues: UdfConversionIssue[],
  path: string
): DocumentBlock[] {
  const output: DocumentBlock[] = [];
  blocks.forEach((block, index) => {
    const blockPath = path + "[" + index + "]";
    switch (block.type) {
      case "paragraph":
        output.push(...mapParagraph(block, assets, issues, blockPath));
        break;
      case "pageBreak":
        output.push({ type: "pageBreak" });
        break;
      case "image": {
        const mapped = imageAsset(block, assets, issues, blockPath);
        if (mapped) output.push(mapped);
        break;
      }
      case "table":
        output.push(mapTable(block, assets, issues, blockPath, (nested, nestedPath) =>
          mapBlocks(nested, assets, issues, nestedPath)
        ));
        break;
    }
  });
  return output;
}

const ALLOWED_CHILDREN: Record<string, ReadonlySet<string>> = {
  template: new Set(["content", "properties", "elements", "styles"]),
  properties: new Set(["pageFormat", "bgImage"]),
  elements: new Set(["header", "footer", "paragraph", "table", "image", "page-break"]),
  header: new Set(["paragraph", "table", "image", "page-break"]),
  footer: new Set(["paragraph", "table", "image", "page-break"]),
  paragraph: new Set(["content", "space", "tab", "image"]),
  table: new Set(["row"]),
  row: new Set(["cell"]),
  cell: new Set(["paragraph", "table", "image", "page-break"]),
  "page-break": new Set(["paragraph"]),
  styles: new Set(["style"])
};

const MODELED_ATTRIBUTES: Record<string, ReadonlySet<string>> = {
  template: new Set(["format_id"]),
  properties: new Set(),
  pageFormat: new Set([
    "mediaSizeName", "paperOrientation", "topMargin", "rightMargin", "bottomMargin", "leftMargin", "headerFOffset", "footerFOffset"
  ]),
  bgImage: new Set([
    "bgImageData", "bgImageLeftMargin", "bgImageUpMargin", "bgImageRigtMargin", "bgImageBottomMargin"
  ]),
  elements: new Set(["resolver"]),
  header: new Set([    "startPage", "stopPage", "pageNumber-spec", "pageNumber-color", "pageNumber-fontFace", "pageNumber-fontSize",
    "pageNumber-fontBold", "pageNumber-fontItalic", "pageNumber-fontUnderline", "pageNumber-foreStr", "pageNumber-afterStr", "pageNumber-seperator", "pageNumber-pageStartNumStr",
    "color-boundary", "background", "foreground"]),
  footer: new Set([    "startPage", "stopPage", "pageNumber-spec", "pageNumber-color", "pageNumber-fontFace", "pageNumber-fontSize",
    "pageNumber-fontBold", "pageNumber-fontItalic", "pageNumber-fontUnderline", "pageNumber-foreStr", "pageNumber-afterStr", "pageNumber-seperator", "pageNumber-pageStartNumStr",
    "color-boundary", "background", "foreground"]),
  paragraph: new Set([
    "Alignment", "bold", "italic", "underline", "strikethrough", "subscript", "superscript", "family", "size", "foreground", "background",
    "LeftIndent", "RightIndent", "FirstLineIndent", "Hanging", "LineSpacing", "SpaceAbove", "SpaceBelow", "SpaceBefore", "SpaceAfter", "TabSet",
    "Bulleted", "Numbered", "BulletType", "NumberType", "ListLevel", "ListId", "name", "description"
  ]),
  content: new Set([
    "startOffset", "length", "bold", "italic", "underline", "strikethrough", "subscript", "superscript", "family", "size", "foreground", "background",
    "Alignment", "LeftIndent", "RightIndent", "name", "description", "FONT_ATTRIBUTE_KEY"
  ]),
  space: new Set(["startOffset", "length"]),
  tab: new Set(["startOffset", "length"]),
  image: new Set(["imageData", "startOffset", "length", "width", "height"]),
  table: new Set(["tableName", "columnCount", "columnSpans", "border", "borderWidth", "borderColor", "borderSpec", "borderStyle"]),
  row: new Set(["rowName", "rowType", "height"]),
  cell: new Set(["colspan", "rowspan", "align", "fillColor", "border", "borderWidth", "borderColor", "borderSpec", "borderStyle"]),
  styles: new Set(),
  style: new Set([
    "name", "family", "size", "bold", "italic", "underline", "strikethrough", "subscript", "superscript", "foreground", "background",
    "description", "FONT_ATTRIBUTE_KEY"
  ])
};

function addIssue(
  issues: UdfConversionIssue[],
  seen: Set<string>,
  issue: UdfConversionIssue
): void {
  const key = issue.code + "|" + issue.path + "|" + issue.message;
  if (seen.has(key)) return;
  seen.add(key);
  issues.push(issue);
}

function auditElement(
  element: XmlElement,
  parentName: string | undefined,
  path: string,
  issues: UdfConversionIssue[],
  seen: Set<string>,
  resolver: string | undefined
): void {
  const allowed = parentName ? ALLOWED_CHILDREN[parentName] : undefined;
  if (parentName && (!allowed || !allowed.has(element.name))) {
    addIssue(issues, seen, {
      code: "XML_ELEMENT_NOT_SUPPORTED",
      severity: "warning",
      path,
      message: "<" + element.name + "> öğesi düzenlenebilir çekirdek modelde temsil edilmiyor; kaynak XML'de korunur."
    });
  }

  const modeled = MODELED_ATTRIBUTES[element.name] ?? new Set<string>();
  for (const attribute of Object.keys(element.attributes)) {
    const supported = modeled.has(attribute);
    if (!supported) {
      addIssue(issues, seen, {
        code: "XML_ATTRIBUTE_NOT_MAPPED",
        severity: "warning",
        path: path + ".@" + attribute,
        message: attribute + " özniteliği çekirdek modele aktarılmıyor."
      });
    }
  }

  if (element.name === "tab") {
    addIssue(issues, seen, {
      code: "TAB_STOP_SEMANTICS_NOT_SUPPORTED",
      severity: "warning",
      path,
      message: "Sekme karakteri metin olarak alınabilir; sekme durağı ve hizalama semantiği çekirdek modele aktarılamıyor."
    });
  }



  const children = element.children;
  children.forEach((child, index) => {
    if (child.type === "element") {
      auditElement(child, element.name, path + "/" + child.name + "[" + index + "]", issues, seen, resolver);
    } else if (child.type === "comment" || child.type === "processing-instruction") {
      addIssue(issues, seen, {
        code: "XML_ANNOTATION_NOT_SUPPORTED",
        severity: "warning",
        path: path + "/node()[" + index + "]",
        message: "XML yorumları veya işleme talimatları düzenlenebilir modele aktarılmıyor."
      });
    }
  });
}

function auditPageGeometry(
  source: UdfReadResult,
  preview: ReturnType<typeof extractUdfPagePreview>,
  issues: UdfConversionIssue[],
  seen: Set<string>
): void {
  if (preview.pageGeometry.usedFallback || preview.pageGeometry.sizeLabel.toUpperCase() !== "A4") {
    addIssue(issues, seen, {
      code: "PAGE_FORMAT_APPROXIMATED",
      severity: "warning",
      path: "/template/properties/pageFormat",
      message: "Sayfa boyutu veya yönü kesin doğrulanamadı; A4 önizleme varsayımı kullanılıyor."
    });
  }

  if (!getXmlChild(source.xml.root, "properties") || !getXmlChild(getXmlChild(source.xml.root, "properties")!, "pageFormat")) {
    addIssue(issues, seen, {
      code: "PAGE_FORMAT_MISSING",
      severity: "warning",
      path: "/template/properties/pageFormat",
      message: "Kaynak sayfa ayarları bulunamadı; A4 varsayılanı kullanılacak."
    });
  }
}

function mapSourceStyle(element: XmlElement): StyleDefinition | undefined {
  const attributes = element.attributes;
  const name = attributes.name?.trim();
  if (!name) return undefined;

  const style: StyleDefinition = { name };
  if (attributes.family) style.fontFamily = attributes.family;
  if (attributes.size !== undefined) {
    const size = Number(attributes.size);
    if (Number.isFinite(size) && size > 0) style.fontSize = size;
  }
  for (const flag of ["bold", "italic", "underline", "strikethrough", "subscript", "superscript"] as const) {
    if (attributes[flag] !== undefined) style[flag] = /^(true|1)$/iu.test(attributes[flag]);
  }
  const color = udfColorToCss(attributes.foreground);
  if (color) style.color = color;
  const background = udfColorToCss(attributes.background);
  if (background) style.background = background;
  if (attributes.description) style.description = attributes.description;
  if (attributes.FONT_ATTRIBUTE_KEY) style.fontAttributeKey = attributes.FONT_ATTRIBUTE_KEY;
  return style;
}

function collectStyles(
  source: UdfReadResult,
  marks: UdfPreviewMarks,
  issues: UdfConversionIssue[],
  seen: Set<string>
): StyleDefinition[] {
  const stylesElement = getXmlChild(source.xml.root, "styles");
  const elementsElement = getXmlChild(source.xml.root, "elements");
  const resolver = elementsElement?.attributes.resolver;
  const sourceStyles = stylesElement ? getXmlChildren(stylesElement, "style") : [];
  const styles = sourceStyles
    .map(mapSourceStyle)
    .filter((style): style is StyleDefinition => style !== undefined);

  if (styles.length > 0 && !resolver) {
    addIssue(issues, seen, {
      code: "STYLE_RESOLVER_UNRESOLVED",
      severity: "warning",
      path: "/template/elements.@resolver",
      message: "Kaynak stiller için etkin çözücü belirlenemedi; stiller tam olarak eşlenemiyor."
    });
  }

  if (styles.length === 0) {
    const style: StyleDefinition = { name: "default" };
    if (marks.fontFamily !== undefined) style.fontFamily = marks.fontFamily;
    if (marks.fontSizePt !== undefined) style.fontSize = marks.fontSizePt;
    if (marks.bold !== undefined) style.bold = marks.bold;
    if (marks.italic !== undefined) style.italic = marks.italic;
    if (marks.underline !== undefined) style.underline = marks.underline;
    if (marks.strikethrough !== undefined) style.strikethrough = marks.strikethrough;
    if (marks.subscript !== undefined) style.subscript = marks.subscript;
    if (marks.superscript !== undefined) style.superscript = marks.superscript;
    if (marks.foreground !== undefined) style.color = marks.foreground;
    if (marks.background !== undefined) style.background = marks.background;
    if (Object.keys(style).length > 1) styles.push(style);
  }

  return styles;
}

/**
 * Converts the supported UDF subset into the normalized core model.
 *
 * By default, any detected omission or approximation blocks the model from
 * being returned. Set allowLossy:true only after reviewing the issue list.
 * The original UDF remains available through writeOriginalUdf(readResult).
 */
export function convertUdfToDocument(
  source: UdfReadResult,
  options: UdfConversionOptions = {}
): UdfConversionResult {
  const issues: UdfConversionIssue[] = [];
  const seen = new Set<string>();
  const preview = extractUdfPagePreview(source, { offsetUnit: options.offsetUnit });

  source.warnings.forEach((message) => addIssue(issues, seen, {
    code: "READER_WARNING",
    severity: "warning",
    path: "/template",
    message
  }));
  preview.warnings.forEach((message) => addIssue(issues, seen, {
    code: "PREVIEW_WARNING",
    severity: "warning",
    path: "/template/elements",
    message
  }));

  const textPoolElement = getXmlChild(source.xml.root, "content");
  if (!textPoolElement) {
    addIssue(issues, seen, {
      code: "TEXT_POOL_MISSING",
      severity: "error",
      path: "/template/content",
      message: "Kaynak metin havuzu bulunamadı; metin aralıkları güvenilir biçimde çözülemez."
    });
  }

  if (!source.formatId) {
    addIssue(issues, seen, {
      code: "FORMAT_ID_ASSUMED",
      severity: "warning",
      path: "/template.@format_id",
      message: "Kaynak format_id özniteliği eksik; türetilen modelde 1.8 varsayılacak."
    });
  }

  const elements = getXmlChild(source.xml.root, "elements");
  if (!elements) {
    addIssue(issues, seen, {
      code: "ELEMENTS_MISSING",
      severity: "error",
      path: "/template/elements",
      message: "Belge gövdesi bulunamadı; düzenlenebilir model oluşturulamaz."
    });
  } else {
    const resolver = elements.attributes.resolver;
    auditElement(source.xml.root, undefined, "/template", issues, seen, resolver);
    source.xml.children.forEach((node: XmlNode, index) => {
      if (node.type === "comment" || (node.type === "processing-instruction" && node.target.toLowerCase() !== "xml")) {
        addIssue(issues, seen, {
          code: "XML_ANNOTATION_NOT_SUPPORTED",
          severity: "warning",
          path: "/node()[" + index + "]",
          message: "XML yorumları veya işleme talimatları düzenlenebilir modele aktarılmıyor."
        });
      }
    });
  }

  const opaqueEntries = source.entryInfo.filter((entry) => entry.path !== "content.xml");
  if (opaqueEntries.length > 0) {
    addIssue(issues, seen, {
      code: "OPAQUE_ARCHIVE_ENTRIES",
      severity: "warning",
      path: "/archive",
      message: "content.xml dışındaki arşiv girdileri (" + opaqueEntries.map((entry) => entry.path).join(", ") +
        ") düzenlenebilir modele aktarılmıyor."
    });
  }

  auditPageGeometry(source, preview, issues, seen);
  const styles = collectStyles(source, preview.defaultMarks, issues, seen);

  const assets: DocumentAsset[] = [];
  const headerElements = elements ? getXmlChildren(elements, "header") : [];
  const footerElements = elements ? getXmlChildren(elements, "footer") : [];
  if (headerElements.length > 1) {
    addIssue(issues, seen, {
      code: "MULTIPLE_HEADER_SECTIONS",
      severity: "warning",
      path: "/template/elements/header",
      message: "Birden fazla üstbilgi bölümü tek bir model alanına birleştiriliyor; sayfa koşulları ayrı ayrı korunamıyor."
    });
  }
  if (footerElements.length > 1) {
    addIssue(issues, seen, {
      code: "MULTIPLE_FOOTER_SECTIONS",
      severity: "warning",
      path: "/template/elements/footer",
      message: "Birden fazla altbilgi bölümü tek bir model alanına birleştiriliyor; sayfa koşulları ayrı ayrı korunamıyor."
    });
  }
  const header = mapBlocks(preview.header, assets, issues, "/template/elements/header");
  const footer = mapBlocks(preview.footer, assets, issues, "/template/elements/footer");
  const headerAttributes = { ...(headerElements[0]?.attributes ?? {}) };
  const footerAttributes = { ...(footerElements[0]?.attributes ?? {}) };
  const blocks: DocumentBlock[] = [];
  preview.pages.forEach((page, pageIndex) => {
    blocks.push(...mapBlocks(page.blocks, assets, issues, "/template/elements/pages[" + pageIndex + "]"));
    if (pageIndex < preview.pages.length - 1) blocks.push({ type: "pageBreak" });
  });

  let background: import("@udf-js/core").PageBackground | undefined;
  if (preview.background) {
    const decoded = decodeImageAsset(preview.background.dataUrl, assets, issues, "/template/properties/bgImage");
    if (decoded) {
      background = {
        assetId: decoded.id,
        ...(preview.background.leftMarginPt !== undefined ? { leftMargin: preview.background.leftMarginPt } : {}),
        ...(preview.background.topMarginPt !== undefined ? { topMargin: preview.background.topMarginPt } : {}),
        ...(preview.background.rightMarginPt !== undefined ? { rightMargin: preview.background.rightMarginPt } : {}),
        ...(preview.background.bottomMarginPt !== undefined ? { bottomMargin: preview.background.bottomMarginPt } : {})
      };
    } else {
      issues.push({
        code: "BACKGROUND_IMAGE_UNAVAILABLE",
        severity: "warning",
        path: "/template/properties/bgImage",
        message: "Sayfa arka plan görseli çözümlenemedi; kaynak XML'de korunur ancak PDF çıktısına aktarılamaz."
      });
    }
  }

  const width = preview.pageGeometry.widthMm * MM_TO_PT;
  const height = preview.pageGeometry.heightMm * MM_TO_PT;
  const document: UdfDocument = {
    formatId: source.formatId ?? "1.8",
    page: {
      media: "A4",
      width,
      height,
      unit: "pt",
      orientation: preview.pageGeometry.orientation,
      margins: { ...preview.pageGeometry.marginsPt },
      ...(Number.isFinite(Number(preview.pageFormat.headerFOffset)) ? { headerOffset: Number(preview.pageFormat.headerFOffset) } : {}),
      ...(Number.isFinite(Number(preview.pageFormat.footerFOffset)) ? { footerOffset: Number(preview.pageFormat.footerFOffset) } : {})
    },
    blocks,
    header,
    headerAttributes,
    footer,
    footerAttributes,
    styles,
    assets,
    ...(background ? { background } : {}),
    extensions: []
  };

  const hasBlockingErrors = issues.some((issue) => issue.severity === "error");
  const requiresLossyApproval = issues.length > 0;
  const approved = options.allowLossy === true;
  return {
    ...(!hasBlockingErrors && (!requiresLossyApproval || approved) ? { document } : {}),
    issues,
    lossless: false,
    requiresLossyApproval
  };
}
