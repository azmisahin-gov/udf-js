import type { UdfDocument } from "@udf-js/core";
import { writeZipContainer } from "@udf-js/container";
import { escapeXmlAttribute, escapeCdata } from "@udf-js/xml";

export interface UdfWriterOptions {
  /** Overrides the in-memory document's formatId. Defaults to document.formatId. */
  formatId?: string;
  /**
   * Unknown extension XML is not interpreted or relocated by this writer.
   * The default is to reject documents containing extensions. Set false only
   * when intentionally creating a new document without those extensions.
   */
  preserveUnknownXml?: boolean;
  /**
   * Additional archive entries to copy verbatim alongside the regenerated
   * content.xml, such as documentproperties.xml. content.xml is always
   * regenerated and any entry with that name is ignored.
   */
  extraEntries?: Readonly<Record<string, Uint8Array>>;
}

export interface UdfWriter {
  write(document: UdfDocument, options?: UdfWriterOptions): Promise<Uint8Array>;
}

export interface UdfWriteResult {
  bytes: Uint8Array;
  contentXml: string;
  textPoolCodePoints: number;
}

const A4_WIDTH_PT = 595.28;
const A4_HEIGHT_PT = 841.89;
const MAX_BLOCK_DEPTH = 64;
const XML_DECLARATION = '<?xml version="1.0" encoding="UTF-8" ?>';

function fail(message: string, path?: string): never {
  throw new Error(path ? "UDF writer: " + message + " (" + path + ")." : "UDF writer: " + message);
}

function assertXmlCharacters(value: string, path: string): void {
  for (const character of value) {
    const codePoint = character.codePointAt(0)!;
    const valid = codePoint === 0x9 || codePoint === 0xa || codePoint === 0xd ||
      (codePoint >= 0x20 && codePoint <= 0xd7ff) ||
      (codePoint >= 0xe000 && codePoint <= 0xfffd) ||
      (codePoint >= 0x10000 && codePoint <= 0x10ffff);
    if (!valid) fail("Text contains a character that XML 1.0 cannot represent", path);
  }
}

function codePointLength(value: string): number {
  let count = 0;
  for (const _character of value) count += 1;
  return count;
}

function numberAttribute(value: number, path: string, minimum: number, maximum: number): string {
  if (!Number.isFinite(value) || value < minimum || value > maximum) {
    fail("Numeric value is outside the supported range", path);
  }
  return String(value);
}

function integerAttribute(value: number, path: string, minimum: number, maximum: number): number {
  numberAttribute(value, path, minimum, maximum);
  if (!Number.isInteger(value)) fail("Value must be a whole number", path);
  return value;
}

function formatNumber(value: number, path: string, minimum: number, maximum: number, decimals = 2): string {
  numberAttribute(value, path, minimum, maximum);
  return value.toFixed(decimals);
}

function alignmentCode(value: string | undefined, path: string): string {
  switch (value ?? "left") {
    case "left": return "0";
    case "center": return "1";
    case "right": return "2";
    case "justify": return "3";
    default: return fail("Unsupported paragraph alignment", path);
  }
}

function colorToArgb(value: string, path: string): number {
  const color = value.trim().toLowerCase();
  const named: Record<string, [number, number, number, number]> = {
    black: [0, 0, 0, 255],
    white: [255, 255, 255, 255],
    red: [255, 0, 0, 255],
    green: [0, 128, 0, 255],
    blue: [0, 0, 255, 255],
    gray: [128, 128, 128, 255],
    grey: [128, 128, 128, 255],
    yellow: [255, 255, 0, 255],
    navy: [0, 0, 128, 255],
    teal: [0, 128, 128, 255],
    maroon: [128, 0, 0, 255],
    purple: [128, 0, 128, 255],
    silver: [192, 192, 192, 255]
  };

  let channels = named[color];
  if (!channels) {
    let match = /^#([0-9a-f]{3})$/iu.exec(color);
    if (match) {
      const hex = match[1]!;
      channels = [
        Number.parseInt(hex[0]! + hex[0]!, 16),
        Number.parseInt(hex[1]! + hex[1]!, 16),
        Number.parseInt(hex[2]! + hex[2]!, 16),
        255
      ];
    }
  }
  if (!channels) {
    const match = /^#([0-9a-f]{6})([0-9a-f]{2})?$/iu.exec(color);
    if (match) {
      const hex = match[1]!;
      channels = [
        Number.parseInt(hex.slice(0, 2), 16),
        Number.parseInt(hex.slice(2, 4), 16),
        Number.parseInt(hex.slice(4, 6), 16),
        match[2] ? Number.parseInt(match[2], 16) : 255
      ];
    }
  }
  if (!channels) {
    const match = /^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})(?:\s*,\s*(0|1|0?\.\d+))?\s*\)$/u.exec(color);
    if (match) {
      const red = Number(match[1]);
      const green = Number(match[2]);
      const blue = Number(match[3]);
      const alpha = match[4] === undefined ? 1 : Number(match[4]);
      if ([red, green, blue].every((channel) => channel >= 0 && channel <= 255) && alpha >= 0 && alpha <= 1) {
        channels = [red, green, blue, Math.round(alpha * 255)];
      }
    }
  }
  if (!channels) fail("Unsupported CSS color; use #RGB, #RRGGBB, #RRGGBBAA, rgb()/rgba(), or a supported named color", path);

  const [red, green, blue, alpha] = channels;
  return ((alpha! << 24) | (red! << 16) | (green! << 8) | blue!) | 0;
}

function serializeMarks(marks: import("@udf-js/core").TextMarks | undefined, path: string): string {
  if (!marks) return "";
  let attributes = "";
  if (marks.fontFamily !== undefined) {
    assertXmlCharacters(marks.fontFamily, path + ".fontFamily");
    if (marks.fontFamily.length === 0 || marks.fontFamily.length > 80) fail("Font family must contain 1 to 80 characters", path);
    attributes += ' family="' + escapeXmlAttribute(marks.fontFamily) + '"';
  }
  if (marks.fontSize !== undefined) {
    attributes += ' size="' + formatNumber(marks.fontSize, path + ".fontSize", 1, 512, 2) + '"';
  }
  if (marks.bold) attributes += ' bold="true"';
  if (marks.italic) attributes += ' italic="true"';
  if (marks.underline) attributes += ' underline="true"';
  if (marks.strikethrough) attributes += ' strikethrough="true"';
  if (marks.subscript) attributes += ' subscript="true"';
  if (marks.superscript) attributes += ' superscript="true"';
  if (marks.color !== undefined) attributes += ' foreground="' + colorToArgb(marks.color, path + ".color") + '"';
  if (marks.background !== undefined) attributes += ' background="' + colorToArgb(marks.background, path + ".background") + '"';
  return attributes;
}

function encodeBase64(bytes: Uint8Array): string {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  let output = "";
  for (let index = 0; index < bytes.length; index += 3) {
    const first = bytes[index]!;
    const hasSecond = index + 1 < bytes.length;
    const hasThird = index + 2 < bytes.length;
    const second = hasSecond ? bytes[index + 1]! : 0;
    const third = hasThird ? bytes[index + 2]! : 0;
    output += alphabet[first >>> 2]!;
    output += alphabet[((first & 3) << 4) | (second >>> 4)]!;
    output += hasSecond ? alphabet[((second & 15) << 2) | (third >>> 6)]! : "=";
    output += hasThird ? alphabet[third & 63]! : "=";
  }
  return output;
}

function detectImageMediaType(bytes: Uint8Array): string | undefined {
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47 &&
    bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a
  ) return "image/png";
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if (
    bytes.length >= 6 &&
    String.fromCharCode(...bytes.subarray(0, 6)) === "GIF87a" ||
    bytes.length >= 6 && String.fromCharCode(...bytes.subarray(0, 6)) === "GIF89a"
  ) return "image/gif";
  return undefined;
}

function serializeBackground(
  document: UdfDocument,
  assets: Map<string, UdfDocument["assets"][number]>
): string {
  const background = document.background;
  if (!background) return "";
  const asset = assets.get(background.assetId);
  if (!asset) fail("Background image asset was not found", "background.assetId");
  if (!detectImageMediaType(asset.data)) {
    fail("Only PNG, JPEG and GIF background images can be embedded", "background.assetId");
  }
  const attributes = ['bgImageData="' + encodeBase64(asset.data) + '"'];
  const margin = (name: string, value: number | undefined, path: string): void => {
    if (value === undefined) return;
    attributes.push(name + '="' + formatNumber(value, path, 0, 720) + '"');
  };
  margin("bgImageLeftMargin", background.leftMargin, "background.leftMargin");
  margin("bgImageUpMargin", background.topMargin, "background.topMargin");
  // UDF spells this attribute "Rigt"; keep the observed spelling for compatibility.
  margin("bgImageRigtMargin", background.rightMargin, "background.rightMargin");
  margin("bgImageBottomMargin", background.bottomMargin, "background.bottomMargin");
  return "<bgImage " + attributes.join(" ") + " />";
}

function serializePageFormat(
  document: UdfDocument,
  assets: Map<string, UdfDocument["assets"][number]>
): string {
  const page = document.page;
  if (page.unit !== "pt") fail("Only point-based page settings are supported", "page.unit");
  if (page.media.toUpperCase() !== "A4") fail("Only A4 page size is currently mapped to a UDF mediaSizeName", "page.media");
  if (Math.abs(page.width - A4_WIDTH_PT) > 1 || Math.abs(page.height - A4_HEIGHT_PT) > 1) {
    fail("A4 page dimensions do not match the supported A4 point dimensions", "page");
  }
  if (page.orientation !== "portrait" && page.orientation !== "landscape") {
    fail("Unsupported page orientation", "page.orientation");
  }

  const margins = page.margins;
  const attrs = [
    'mediaSizeName="1"',
    'leftMargin="' + formatNumber(margins.left, "page.margins.left", 0, 360) + '"',
    'rightMargin="' + formatNumber(margins.right, "page.margins.right", 0, 360) + '"',
    'topMargin="' + formatNumber(margins.top, "page.margins.top", 0, 360) + '"',
    'bottomMargin="' + formatNumber(margins.bottom, "page.margins.bottom", 0, 360) + '"',
    'paperOrientation="' + (page.orientation === "landscape" ? "0" : "1") + '"',
    'headerFOffset="' + formatNumber(page.headerOffset ?? 20, "page.headerOffset", 0, 360) + '"',
    'footerFOffset="' + formatNumber(page.footerOffset ?? 35.4, "page.footerOffset", 0, 360) + '"'
  ];
  return "<properties><pageFormat " + attrs.join(" ") + " />" + serializeBackground(document, assets) + "</properties>";
}

function serializeStyles(document: UdfDocument, resolver: string): string {
  const definitions = new Map<string, UdfDocument["styles"][number]>();
  for (const style of document.styles) {
    assertXmlCharacters(style.name, "styles.name");
    if (!style.name.trim() || style.name.length > 80) fail("Style names must contain 1 to 80 characters", "styles");
    if (definitions.has(style.name)) fail("Duplicate style name", "styles." + style.name);
    definitions.set(style.name, style);
  }
  const hasDefault = definitions.has("default");
  const hasResolver = definitions.has(resolver);
  if (!hasDefault) {
    definitions.set("default", {
      name: "default", fontFamily: "Dialog", fontSize: 12, bold: false, italic: false, color: "#333333"
    });
  }
  if (!hasResolver) {
    definitions.set(resolver, { name: resolver, fontFamily: "Times New Roman", fontSize: 12 });
  }

  const styles = [...definitions.values()].map((style) => {
    // Match the blank UYAP template's built-in styles when the document does
    // not define them itself.
    if (!hasDefault && style.name === "default") {
      return '<style name="default" description="Geçerli" family="Dialog" size="12" bold="false" italic="false" FONT_ATTRIBUTE_KEY="javax.swing.plaf.FontUIResource[family=Dialog,name=Dialog,style=plain,size=12]" foreground="-13421773" />';
    }
    if (!hasResolver && style.name === resolver) {
      return '<style name="' + escapeXmlAttribute(style.name) + '" family="Times New Roman" size="12" description="Gövde" />';
    }
    let attributes = ' name="' + escapeXmlAttribute(style.name) + '"';
    if (style.fontFamily !== undefined) {
      assertXmlCharacters(style.fontFamily, "styles." + style.name + ".fontFamily");
      attributes += ' family="' + escapeXmlAttribute(style.fontFamily) + '"';
    }
    if (style.fontSize !== undefined) {
      attributes += ' size="' + formatNumber(style.fontSize, "styles." + style.name + ".fontSize", 1, 512, 2) + '"';
    }
    if (style.bold !== undefined) attributes += ' bold="' + String(style.bold) + '"';
    if (style.italic !== undefined) attributes += ' italic="' + String(style.italic) + '"';
    if (style.underline !== undefined) attributes += ' underline="' + String(style.underline) + '"';
    if (style.strikethrough !== undefined) attributes += ' strikethrough="' + String(style.strikethrough) + '"';
    if (style.subscript !== undefined) attributes += ' subscript="' + String(style.subscript) + '"';
    if (style.superscript !== undefined) attributes += ' superscript="' + String(style.superscript) + '"';
    if (style.color !== undefined) attributes += ' foreground="' + colorToArgb(style.color, "styles." + style.name + ".color") + '"';
    if (style.background !== undefined) attributes += ' background="' + colorToArgb(style.background, "styles." + style.name + ".background") + '"';
    if (style.description !== undefined) {
      assertXmlCharacters(style.description, "styles." + style.name + ".description");
      attributes += ' description="' + escapeXmlAttribute(style.description) + '"';
    }
    if (style.fontAttributeKey !== undefined) {
      assertXmlCharacters(style.fontAttributeKey, "styles." + style.name + ".fontAttributeKey");
      attributes += ' FONT_ATTRIBUTE_KEY="' + escapeXmlAttribute(style.fontAttributeKey) + '"';
    }
    return "<style" + attributes + " />";
  });
  return "<styles>" + styles.join("") + "</styles>";
}

function createTextPoolBuilder() {
  const parts: string[] = [];
  let offset = 0;
  return {
    append(value: string): { startOffset: number; length: number } {
      assertXmlCharacters(value, "content");
      const startOffset = offset;
      parts.push(value);
      offset += codePointLength(value);
      return { startOffset, length: offset - startOffset };
    },
    get value(): string { return parts.join(""); },
    get length(): number { return offset; }
  };
}

function imageXml(
  assetId: string,
  width: number | undefined,
  height: number | undefined,
  assets: Map<string, UdfDocument["assets"][number]>,
  pool: ReturnType<typeof createTextPoolBuilder>,
  path: string
): string {
  const asset = assets.get(assetId);
  if (!asset) fail("Image block references a missing asset", path + ".assetId");
  const mediaType = detectImageMediaType(asset.data);
  if (!mediaType) fail("Only PNG, JPEG and GIF image assets can be embedded", path + ".assetId");
  if (asset.mediaType !== mediaType && asset.mediaType !== "application/octet-stream") {
    fail("Image asset mediaType does not match its binary signature", path + ".mediaType");
  }
  const dimensions = {
    width: formatNumber(width ?? 160, path + ".width", 1, 2000, 1),
    height: formatNumber(height ?? 100, path + ".height", 1, 2000, 1)
  };
  // UYAP uses U+00B8 (cedilla) as the one-character image placeholder.
  const range = pool.append("\u00B8");
  return '<image imageData="' + encodeBase64(asset.data) +
    '" startOffset="' + range.startOffset + '" length="1" width="' + dimensions.width +
    '" height="' + dimensions.height + '" />';
}

function serializeParagraph(
  block: Extract<UdfDocument["blocks"][number], { type: "paragraph" }>,
  pool: ReturnType<typeof createTextPoolBuilder>,
  path: string,
  inCell = false
): string {
  const alignment = alignmentCode(block.alignment, path + ".alignment");
  const leftIndent = block.leftIndent ?? (inCell ? 3 : undefined);
  const rightIndent = block.rightIndent ?? (inCell ? 1 : undefined);
  const indentDecimals = inCell ? 1 : 2;
  const attributes = ['Alignment="' + alignment + '"'];
  if (block.bulleted) {
    const bulletType = block.bulletType ?? "BULLET_TYPE_ELLIPSE";
    assertXmlCharacters(bulletType, path + ".bulletType");
    attributes.push('Bulleted="true"');
    attributes.push('BulletType="' + escapeXmlAttribute(bulletType) + '"');
  }
  if (block.numbered) {
    const numberType = block.numberType ?? "NUMBER_TYPE_NUMBER_DOT";
    assertXmlCharacters(numberType, path + ".numberType");
    attributes.push('Numbered="true"');
    attributes.push('NumberType="' + escapeXmlAttribute(numberType) + '"');
  }
  if (block.bulleted || block.numbered) {
    attributes.push('ListLevel="' + integerAttribute(block.listLevel ?? 1, path + ".listLevel", 0, 32) + '"');
    attributes.push('ListId="' + integerAttribute(block.listId ?? 1, path + ".listId", 0, 1_000_000) + '"');
  }
  if (leftIndent !== undefined) attributes.push('LeftIndent="' + formatNumber(leftIndent, path + ".leftIndent", -720, 720, indentDecimals) + '"');
  if (rightIndent !== undefined) attributes.push('RightIndent="' + formatNumber(rightIndent, path + ".rightIndent", -720, 720, indentDecimals) + '"');
  if (block.firstLineIndent !== undefined) attributes.push('FirstLineIndent="' + formatNumber(block.firstLineIndent, path + ".firstLineIndent", -720, 720) + '"');
  // UDF stores line spacing as an increment over single spacing (1.08 -> 0.08).
  if (block.lineSpacing !== undefined) attributes.push('LineSpacing="' + formatNumber(block.lineSpacing - 1, path + ".lineSpacing", -0.9, 3) + '"');
  if (block.spaceBefore !== undefined) attributes.push('SpaceAbove="' + formatNumber(block.spaceBefore, path + ".spaceBefore", 0, 720) + '"');
  if (block.spaceAfter !== undefined) attributes.push('SpaceBelow="' + formatNumber(block.spaceAfter, path + ".spaceAfter", 0, 720) + '"');
  if (block.tabStops?.length) {
    if (block.tabStops.length > 100) fail("A paragraph cannot contain more than 100 tab stops", path + ".tabStops");
    const encoded = block.tabStops.map((stop, index) => {
      const stopPath = path + ".tabStops[" + index + "]";
      return formatNumber(stop.position, stopPath + ".position", 0, 2000) + ":" +
        integerAttribute(stop.alignmentCode, stopPath + ".alignmentCode", 0, 9) + ":" +
        integerAttribute(stop.leaderCode, stopPath + ".leaderCode", 0, 9);
    }).join(",");
    attributes.push('TabSet="' + encoded + '"');
  }

  // UYAP repeats the paragraph alignment and cell indents on content ranges
  // inside table cells.
  const cellContentAttributes = inCell
    ? ' Alignment="' + alignment + '"' +
      (leftIndent !== undefined ? ' LeftIndent="' + formatNumber(leftIndent, path + ".leftIndent", -720, 720, indentDecimals) + '"' : '') +
      (rightIndent !== undefined ? ' RightIndent="' + formatNumber(rightIndent, path + ".rightIndent", -720, 720, indentDecimals) + '"' : '')
    : '';

  const isEmpty = block.runs.length === 0 || block.runs.every((run) => run.text.length === 0);
  let contents = "";
  if (isEmpty) {
    if (inCell) {
      // UYAP table cells use a space plus newline (length 2) by default.
      const range = pool.append(" \n");
      contents = '<content' + cellContentAttributes + ' startOffset="' + range.startOffset + '" length="2" />';
    } else {
      // Top-level empty paragraphs reference a single newline.
      const range = pool.append("\n");
      contents = '<content startOffset="' + range.startOffset + '" length="1" />';
    }
  } else {
    const runs = block.runs.map((run) => ({ ...run }));
    const lastRun = runs.at(-1);
    // UYAP paragraphs own their trailing newline. Attaching it to the last
    // text run keeps the caret reachable at the end of the sentence.
    let needsTerminatorNode = false;
    if (lastRun?.type === "text" && !lastRun.text.endsWith("\n")) {
      lastRun.text += "\n";
    } else if (lastRun && !lastRun.text.endsWith("\n")) {
      needsTerminatorNode = true;
    }

    runs.forEach((run, runIndex) => {
      if (typeof run.text !== "string") fail("Text run content must be a string", path + ".runs[" + runIndex + "]");
      const range = pool.append(run.text);
      if (run.type === "tab") {
        if (run.text !== "\t") fail("Tab runs must contain exactly one tab character", path + ".runs[" + runIndex + "]");
        contents += '<tab' + cellContentAttributes + ' startOffset="' + range.startOffset + '" length="' + range.length + '" />';
      } else {
        contents += '<content' + cellContentAttributes + ' startOffset="' + range.startOffset + '" length="' + range.length +
          '"' + serializeMarks(run.marks, path + ".runs[" + runIndex + "].marks") + ' />';
      }
    });

    if (needsTerminatorNode) {
      const terminator = pool.append("\n");
      contents += '<content' + cellContentAttributes + ' startOffset="' + terminator.startOffset +
        '" length="1" />';
    }
  }
  return isEmpty && !inCell
    ? "<paragraph>" + contents + "</paragraph>"
    : "<paragraph " + attributes.join(" ") + ">" + contents + "</paragraph>";
}


function serializeSectionAttributes(attributes: Readonly<Record<string, string>>, path: string): string {
  const pairs: string[] = [];
  for (const [name, value] of Object.entries(attributes)) {
    if (!/^[A-Za-z_:][A-Za-z0-9_.:-]*$/u.test(name)) {
      fail("Invalid XML attribute name in page section metadata", path + "." + name);
    }
    assertXmlCharacters(value, path + "." + name);
    pairs.push(name + '="' + escapeXmlAttribute(value) + '"');
  }
  return pairs.length ? " " + pairs.join(" ") : "";
}

function serializeBlock(
  block: UdfDocument["blocks"][number],
  pool: ReturnType<typeof createTextPoolBuilder>,
  assets: Map<string, UdfDocument["assets"][number]>,
  path: string,
  depth: number,
  inCell = false
): string {
  if (depth > MAX_BLOCK_DEPTH) fail("Document block nesting exceeds the supported depth", path);

  switch (block.type) {
    case "paragraph":
      return serializeParagraph(block, pool, path, inCell);
    case "pageBreak": {
      // UYAP 5.4.20 ignores an empty <page-break/>; it writes a one-line
      // paragraph inside the page break instead.
      const range = pool.append("\n");
      return '<page-break><paragraph><content startOffset="' + range.startOffset +
        '" length="1" /></paragraph></page-break>';
    }
    case "image": {
      // UYAP Editor places images inside a paragraph, not as a direct child of
      // elements/cell/header. Cell images are preceded by a one-character
      // <space> node; body images are not.
      if (inCell) {
        const space = pool.append(" ");
        const image = imageXml(block.assetId, block.width, block.height, assets, pool, path);
        const terminator = pool.append("\n");
        const attributes = ' Alignment="0" LeftIndent="3.0" RightIndent="1.0"';
        return '<paragraph' + attributes + '>' +
          '<space' + attributes + ' startOffset="' + space.startOffset + '" length="1" />' +
          image +
          '<content' + attributes + ' startOffset="' + terminator.startOffset + '" length="1" />' +
          '</paragraph>';
      }
      const image = imageXml(block.assetId, block.width, block.height, assets, pool, path);
      const terminator = pool.append("\n");
      return '<paragraph>' + image +
        '<content startOffset="' + terminator.startOffset + '" length="1" /></paragraph>';
    }
    case "table": {
      const rows = block.rows.map((row, rowIndex) => {
        const cells = row.cells.map((cell, cellIndex) => {
          const cellPath = path + ".rows[" + rowIndex + "].cells[" + cellIndex + "]";
          const colSpan = integerAttribute(cell.colSpan ?? 1, cellPath + ".colSpan", 1, 100);
          const rowSpan = integerAttribute(cell.rowSpan ?? 1, cellPath + ".rowSpan", 1, 100);
          // Observed UYAP cells carry only span attributes; borders come from
          // the table's border="borderCell". Extra cell styling is not written.
          const attributes: string[] = [];
          if (colSpan > 1) attributes.push('colspan="' + colSpan + '"');
          if (rowSpan > 1) attributes.push('rowspan="' + rowSpan + '"');

          const cellBlocks = cell.blocks.length > 0
            ? cell.blocks.map((nested, nestedIndex) =>
                serializeBlock(nested, pool, assets, cellPath + ".blocks[" + nestedIndex + "]", depth + 1, true)
              ).join("")
            : serializeParagraph({ type: "paragraph", runs: [] }, pool, cellPath + ".empty", true);
          return "<cell" + (attributes.length ? " " + attributes.join(" ") : "") + ">" + cellBlocks + "</cell>";
        }).join("");
        const rowHeight = row.height === undefined ? "" :
          ' height="' + formatNumber(row.height, path + ".rows[" + rowIndex + "].height", 0, 1000) + '"';
        return '<row rowName="row' + (rowIndex + 1) + '" rowType="dataRow"' + rowHeight + ">" + cells + "</row>";
      }).join("");
      const columnCount = Math.max(1, ...block.rows.map((row, rowIndex) =>
        row.cells.reduce((sum, cell, cellIndex) =>
          sum + integerAttribute(cell.colSpan ?? 1, path + ".rows[" + rowIndex + "].cells[" + cellIndex + "].colSpan", 1, 100), 0)
      ));
      const tableName = block.name ?? "Sabit";
      assertXmlCharacters(tableName, path + ".name");
      // Observed columnSpans values are whole points ("100,100,...").
      const widths = block.columnWidths?.length
        ? ' columnSpans="' + block.columnWidths.map((value, index) =>
            formatNumber(value, path + ".columnWidths[" + index + "]", 1, 3000, 0)
          ).join(",") + '"'
        : "";
      const borderless = block.border?.style === "none" ||
        (block.border !== undefined && block.border.width <= 0) ||
        (block.border?.edges !== undefined && block.border.edges.length === 0);
      let borderAttributes = "";
      if (!borderless && block.border) {
        const edges = block.border.edges ?? ["top", "right", "bottom", "left"];
        const borderSpec =
          (edges.includes("top") ? 1 : 0) |
          (edges.includes("right") ? 2 : 0) |
          (edges.includes("bottom") ? 4 : 0) |
          (edges.includes("left") ? 8 : 0);
        borderAttributes =
          ' borderWidth="' + formatNumber(block.border.width, path + ".border.width", 0.01, 20) + '"' +
          (block.border.color ? ' borderColor="' + colorToArgb(block.border.color, path + ".border.color") + '"' : "") +
          ' borderSpec="' + borderSpec + '"' +
          ' borderStyle="borderStyle-' + block.border.style + '"';
      }
      return '<table tableName="' + escapeXmlAttribute(tableName) + '" columnCount="' + columnCount + '"' +
        widths + ' border="' + (borderless ? "borderNone" : "borderCell") + '"' + borderAttributes + ">" +
        rows + "</table>";
    }
    default:
      return fail("Unsupported document block type", path);
  }
}

function serializeBlocks(
  blocks: UdfDocument["blocks"],
  pool: ReturnType<typeof createTextPoolBuilder>,
  assets: Map<string, UdfDocument["assets"][number]>,
  path: string
): string {
  return blocks.map((block, index) =>
    serializeBlock(block, pool, assets, path + "[" + index + "]", 0)
  ).join("");
}

export function serializeUdfXml(document: UdfDocument, options: UdfWriterOptions = {}): UdfWriteResult {
  if (!document || typeof document !== "object") fail("A document model is required");
  const formatId = options.formatId ?? document.formatId;
  if (!formatId || !formatId.trim()) fail("A non-empty formatId is required", "formatId");
  assertXmlCharacters(formatId, "formatId");

  if (document.extensions.length > 0 && options.preserveUnknownXml !== false) {
    fail("The document contains unknown XML extensions that this Writer cannot safely relocate. Set preserveUnknownXml:false only to explicitly omit them", "extensions");
  }

  const resolver = "hvl-default";
  const pool = createTextPoolBuilder();
  const assets = new Map<string, UdfDocument["assets"][number]>();
  for (const asset of document.assets) {
    if (!asset.id || assets.has(asset.id)) fail("Asset IDs must be unique and non-empty", "assets");
    assets.set(asset.id, asset);
  }

  // Serialize every section before reading pool.value: each section appends its
  // text to the shared pool, so the <content> CDATA must be written last.
  const headerXml = document.header.length || Object.keys(document.headerAttributes).length
    ? "<header" + serializeSectionAttributes(document.headerAttributes, "header") + ">" +
      serializeBlocks(document.header, pool, assets, "header") + "</header>"
    : "";
  let body = serializeBlocks(document.blocks, pool, assets, "blocks");
  if (document.blocks.at(-1)?.type === "table") {
    // UYAP keeps an editable paragraph after a trailing table.
    const range = pool.append("\n");
    body += '<paragraph><content startOffset="' + range.startOffset + '" length="1" /></paragraph>';
  }
  const footerXml = document.footer.length || Object.keys(document.footerAttributes).length
    ? "<footer" + serializeSectionAttributes(document.footerAttributes, "footer") + ">" +
      serializeBlocks(document.footer, pool, assets, "footer") + "</footer>"
    : "";

  if (document.blocks.length === 0) {
    const range = pool.append("\n");
    body = '<paragraph><content startOffset="' + range.startOffset + '" length="1" /></paragraph>';
  }

  const xml = [
    XML_DECLARATION,
    '<template format_id="' + escapeXmlAttribute(formatId) + '" >',
    "<content><![CDATA[" + escapeCdata(pool.value) + "]]></content>",
    serializePageFormat(document, assets),
    '<elements resolver="' + resolver + '" >' + headerXml + body + footerXml + "</elements>",
    serializeStyles(document, resolver),
    "</template>"
  ].join("\n");

  const entries = Object.create(null) as Record<string, Uint8Array>;
  for (const [path, data] of Object.entries(options.extraEntries ?? {})) {
    if (path === "content.xml") continue;
    if (!(data instanceof Uint8Array)) {
      fail("Extra archive entries must be Uint8Array payloads", "extraEntries." + path);
    }
    entries[path] = new Uint8Array(data);
  }
  entries["content.xml"] = new TextEncoder().encode(xml);

  return { bytes: writeZipContainer(entries), contentXml: xml, textPoolCodePoints: pool.length };
}

export async function writeUdf(document: UdfDocument, options: UdfWriterOptions = {}): Promise<Uint8Array> {
  return serializeUdfXml(document, options).bytes;
}

export const udfWriter: UdfWriter = { write: writeUdf };
