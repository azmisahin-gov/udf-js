import type {
  DocumentBlock,
  DocumentAsset,
  StyleDefinition,
  TextMarks,
  UdfDocument
} from "@udf-js/core";
import { getXmlChild, getXmlChildren, type XmlElement, type XmlNode } from "@udf-js/xml";
import type { UdfReadResult } from "./index.js";
import {
  extractUdfPagePreview,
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
const MAX_IMAGE_BYTES = 6 * 1024 * 1024;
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

function imageAsset(
  image: UdfPreviewImage,
  assets: DocumentAsset[],
  issues: UdfConversionIssue[],
  path: string
): DocumentBlock | undefined {
  if (!image.dataUrl) {
    issues.push({
      code: "IMAGE_DATA_UNAVAILABLE",
      severity: "warning",
      path,
      message: "Görsel verisi çözümlenemedi; kaynak XML'de korunur ancak düzenlenebilir modele aktarılamaz."
    });
    return undefined;
  }

  const match = /^data:(image\/(?:png|jpeg|gif));base64,([A-Za-z0-9+/]+={0,2})$/u.exec(image.dataUrl);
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
      message: "Görsel 6 MiB dönüştürme sınırını aşıyor; görsel kaynak dosyada korunur."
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
  return {
    type: "image",
    assetId: id,
    alt: image.alt,
    ...(image.widthPt !== undefined ? { width: image.widthPt } : {}),
    ...(image.heightPt !== undefined ? { height: image.heightPt } : {})
  };
}

function mapMarks(marks: UdfPreviewMarks, issues: UdfConversionIssue[], path: string): TextMarks | undefined {
  if (marks.strikethrough || marks.subscript || marks.superscript || marks.background) {
    issues.push({
      code: "TEXT_MARKS_NOT_SUPPORTED",
      severity: "warning",
      path,
      message: "Üstü çizili, alt/üst simge veya metin arka planı biçimi çekirdek modele aktarılamıyor."
    });
  }

  const result: TextMarks = {};
  if (marks.bold !== undefined) result.bold = marks.bold;
  if (marks.italic !== undefined) result.italic = marks.italic;
  if (marks.underline !== undefined) result.underline = marks.underline;
  if (marks.fontFamily !== undefined) result.fontFamily = marks.fontFamily;
  if (marks.fontSizePt !== undefined) result.fontSize = marks.fontSizePt;
  if (marks.foreground !== undefined) {
    if (marks.foreground.startsWith("rgba(")) {
      issues.push({
        code: "ALPHA_TEXT_COLOR_NOT_SUPPORTED",
        severity: "warning",
        path,
        message: "Saydam metin rengi çekirdek modelin renk alanına güvenle aktarılamıyor."
      });
    } else {
      result.color = marks.foreground;
    }
  }
  return Object.keys(result).length > 0 ? result : undefined;
}

function mapParagraph(
  paragraph: UdfPreviewParagraph,
  assets: DocumentAsset[],
  issues: UdfConversionIssue[],
  path: string
): DocumentBlock[] {
  const output: DocumentBlock[] = [];
  let textRuns: Array<{ type: "text"; text: string; marks?: TextMarks }> = [];
  let hadImage = false;

  const flushText = (): void => {
    if (textRuns.length > 0) {
      output.push({
        type: "paragraph",
        runs: textRuns,
        ...(paragraph.alignment ? { alignment: paragraph.alignment } : {})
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
      ...(paragraph.alignment ? { alignment: paragraph.alignment } : {})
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

  if (paragraph.listMarker) {
    issues.push({
      code: "LIST_MARKER_NOT_SUPPORTED",
      severity: "warning",
      path,
      message: "Liste işareti/numarası çekirdek belge modelinde temsil edilmiyor."
    });
  }

  return output;
}

function mapTable(
  table: UdfPreviewTable,
  assets: DocumentAsset[],
  issues: UdfConversionIssue[],
  path: string,
  mapBlocks: (blocks: UdfPreviewBlock[], path: string) => DocumentBlock[]
): DocumentBlock {
  if (table.columnWidthsPt?.length) {
    issues.push({
      code: "TABLE_COLUMN_WIDTHS_NOT_SUPPORTED",
      severity: "warning",
      path,
      message: "Tablo sütun genişlikleri çekirdek modele aktarılamıyor."
    });
  }

  table.rows.forEach((row, rowIndex) => {
    if (row.heightPt !== undefined || Object.keys(row.attributes).some((key) => key !== "rowName" && key !== "rowType")) {
      issues.push({
        code: "TABLE_ROW_FORMAT_NOT_SUPPORTED",
        severity: "warning",
        path: path + ".rows[" + rowIndex + "]",
        message: "Satır yüksekliği veya ek satır özellikleri çekirdek modele aktarılamıyor."
      });
    }
  });

  return {
    type: "table",
    rows: table.rows.map((row, rowIndex) => ({
      cells: row.cells.map((cell, cellIndex) => {
        const cellPath = path + ".rows[" + rowIndex + "].cells[" + cellIndex + "]";
        if (
          cell.verticalAlign || cell.backgroundColor ||
          cell.borderTop || cell.borderRight || cell.borderBottom || cell.borderLeft
        ) {
          issues.push({
            code: "TABLE_CELL_FORMAT_NOT_SUPPORTED",
            severity: "warning",
            path: cellPath,
            message: "Hücre hizası, dolgu rengi veya kenarlıkları çekirdek modele aktarılamıyor."
          });
        }
        return {
          blocks: mapBlocks(cell.blocks, cellPath + ".blocks"),
          ...(cell.colSpan !== undefined ? { colSpan: cell.colSpan } : {}),
          ...(cell.rowSpan !== undefined ? { rowSpan: cell.rowSpan } : {})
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
  properties: new Set(["pageFormat"]),
  elements: new Set(["header", "footer", "paragraph", "table", "image", "page-break"]),
  header: new Set(["paragraph", "table", "image", "page-break"]),
  footer: new Set(["paragraph", "table", "image", "page-break"]),
  paragraph: new Set(["content", "space", "tab", "image"]),
  table: new Set(["row"]),
  row: new Set(["cell"]),
  cell: new Set(["paragraph", "table", "image", "page-break"]),
  styles: new Set(["style"])
};

const MODELED_ATTRIBUTES: Record<string, ReadonlySet<string>> = {
  template: new Set(["format_id"]),
  properties: new Set(),
  pageFormat: new Set([
    "mediaSizeName", "paperOrientation", "topMargin", "rightMargin", "bottomMargin", "leftMargin"
  ]),
  elements: new Set(["resolver"]),
  header: new Set(),
  footer: new Set(),
  paragraph: new Set([
    "Alignment", "bold", "italic", "underline", "family", "size", "foreground"
  ]),
  content: new Set([
    "startOffset", "length", "bold", "italic", "underline", "family", "size", "foreground"
  ]),
  space: new Set(["startOffset", "length"]),
  tab: new Set(["startOffset", "length"]),
  image: new Set(["imageData", "startOffset", "length", "width", "height"]),
  table: new Set(["tableName", "columnCount"]),
  row: new Set(["rowName", "rowType"]),
  cell: new Set(["colspan", "rowspan"]),
  styles: new Set(),
  style: new Set(["name", "family", "size", "bold", "italic", "underline", "foreground"])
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
    let supported = modeled.has(attribute);
    if (element.name === "style" && element.attributes.name !== resolver) supported = false;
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

  if (element.name === "header" || element.name === "footer") {
    const hasContent = getXmlChildren(element).length > 0 || Boolean(element.attributes["pageNumber-spec"]);
    if (hasContent) {
      addIssue(issues, seen, {
        code: "HEADER_FOOTER_NOT_SUPPORTED",
        severity: "warning",
        path,
        message: "Üstbilgi/altbilgi ve dinamik sayfa alanları çekirdek modelde temsil edilmiyor."
      });
    }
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
  const selectedStyle = resolver
    ? sourceStyles.find((style) => style.attributes.name === resolver)
    : undefined;

  if (sourceStyles.some((style) => style.attributes.name !== resolver)) {
    addIssue(issues, seen, {
      code: "ADDITIONAL_STYLES_NOT_SUPPORTED",
      severity: "warning",
      path: "/template/styles",
      message: "Etkin olmayan adlandırılmış stiller çekirdek modele aktarılmıyor."
    });
  }

  if (!selectedStyle && sourceStyles.length > 0) {
    addIssue(issues, seen, {
      code: "STYLE_RESOLVER_UNRESOLVED",
      severity: "warning",
      path: "/template/elements.@resolver",
      message: "Kaynak stiller için etkin çözücü belirlenemedi; stiller tam olarak eşlenemiyor."
    });
  }

  const style: StyleDefinition = { name: "default" };
  if (marks.fontFamily !== undefined) style.fontFamily = marks.fontFamily;
  if (marks.fontSizePt !== undefined) style.fontSize = marks.fontSizePt;
  if (marks.bold !== undefined) style.bold = marks.bold;
  if (marks.italic !== undefined) style.italic = marks.italic;
  if (marks.underline !== undefined) style.underline = marks.underline;
  if (marks.foreground !== undefined && !marks.foreground.startsWith("rgba(")) style.color = marks.foreground;

  const hasProperties = Object.keys(style).length > 1;
  return hasProperties ? [style] : [];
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

  if (preview.header.length > 0 || preview.footer.length > 0) {
    addIssue(issues, seen, {
      code: "HEADER_FOOTER_NOT_SUPPORTED",
      severity: "warning",
      path: "/template/elements",
      message: "Üstbilgi ve altbilgi içeriği core modelinde saklanamıyor."
    });
  }

  const assets: DocumentAsset[] = [];
  const blocks: DocumentBlock[] = [];
  preview.pages.forEach((page, pageIndex) => {
    blocks.push(...mapBlocks(page.blocks, assets, issues, "/template/elements/pages[" + pageIndex + "]"));
    if (pageIndex < preview.pages.length - 1) blocks.push({ type: "pageBreak" });
  });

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
      margins: { ...preview.pageGeometry.marginsPt }
    },
    blocks,
    styles,
    assets,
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
