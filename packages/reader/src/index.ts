import { decodeUtf8, readZipContainer, type ReadContainerOptions } from "@udf-js/container";
import { createUdfTextPoolView, type UdfOffsetUnit, type UdfTextPoolView } from "./text-pool.js";
import {
  getXmlChild,
  getXmlChildren,
  getXmlText,
  parseXml,
  serializeXmlDocument,
  type ParseXmlOptions,
  type XmlDocument
} from "@udf-js/xml";

export interface UdfReaderOptions extends ReadContainerOptions {
  xml?: ParseXmlOptions;
}

export interface UdfContainerEntryInfo {
  path: string;
  size: number;
}

export interface UdfReadResult {
  formatId: string | undefined;
  contentTextPool: string | undefined;
  xml: XmlDocument;
  originalContentXml: string;
  /** Exact original archive bytes, available for a no-edit preservation export. */
  originalBytes: Uint8Array;
  /** Copied archive entry payloads; unknown files are retained, not discarded. */
  entries: Readonly<Record<string, Uint8Array>>;
  entryInfo: UdfContainerEntryInfo[];
  warnings: string[];
}

/**
 * Reads a UDF ZIP candidate and safely parses content.xml.
 *
 * The parsed XML tree is deliberately generic. Unverified offsets, enum
 * values, table/image placement, metadata, and other extensions remain in the
 * source tree and are not guessed into a simplified editor model.
 */
export function readUdf(input: Uint8Array, options: UdfReaderOptions = {}): UdfReadResult {
  const archiveEntries = readZipContainer(input, options);
  const contentBytes = archiveEntries["content.xml"];
  if (!contentBytes) throw new Error("UDF archive does not contain content.xml.");

  const originalContentXml = decodeUtf8(contentBytes);
  const xml = parseXml(originalContentXml, options.xml);
  if (xml.root.name !== "template") {
    throw new Error(`Unsupported UDF XML root element: <${xml.root.name}>; expected <template>.`);
  }

  const contentNode = getXmlChild(xml.root, "content");
  const warnings: string[] = [];
  if (!contentNode) warnings.push("The template has no top-level content text-pool element.");

  const entries = Object.create(null) as Record<string, Uint8Array>;
  const entryInfo = Object.entries(archiveEntries)
    .map(([path, data]) => {
      entries[path] = new Uint8Array(data);
      return { path, size: data.byteLength };
    })
    .sort((a, b) => a.path.localeCompare(b.path));

  return {
    formatId: xml.root.attributes.format_id,
    contentTextPool: contentNode ? getXmlText(contentNode) : undefined,
    xml,
    originalContentXml,
    originalBytes: new Uint8Array(input),
    entries,
    entryInfo,
    warnings
  };
}

/** Returns the exact original content.xml source, without formatting changes. */
export function getOriginalContentXml(document: UdfReadResult): string {
  return serializeXmlDocument(document.xml);
}

/** Returns the exact original UDF bytes. This is not a serializer for edited content. */
export function writeOriginalUdf(document: UdfReadResult): Uint8Array {
  return new Uint8Array(document.originalBytes);
}

/** Legacy inspection facade retained for compatibility with the first prototype. */
export interface UdfContainerInspection {
  container: "zip";
  entries: UdfContainerEntryInfo[];
  contentXml?: string;
  semanticParsing: "source-preserving-xml";
}

export function inspectUdfContainer(input: Uint8Array): UdfContainerInspection {
  const document = readUdf(input);
  return {
    container: "zip",
    entries: document.entryInfo,
    contentXml: document.originalContentXml,
    semanticParsing: "source-preserving-xml"
  };
}


export interface UdfPlainTextOptions {
  /** Include separately stored header/footer text, prefixed with a label. */
  includeHeadersAndFooters?: boolean;
  /** Text inserted between cells when flattening a table. */
  tableCellSeparator?: string;
  /** Placeholder used for images because their pixels are not plain text. */
  imagePlaceholder?: string;
  /** UDF offsets default to Unicode code points; UTF-16 is an explicit compatibility override. */
  offsetUnit?: UdfOffsetUnit;
}

export interface UdfPlainTextResult {
  text: string;
  warnings: string[];
}

function rangeFromPool(
  element: import("@udf-js/xml").XmlElement,
  pool: UdfTextPoolView,
  warnings: Set<string>
): string | undefined {
  const startValue = element.attributes.startOffset;
  const lengthValue = element.attributes.length;
  if (startValue === undefined && lengthValue === undefined) return undefined;

  const start = Number(startValue);
  const length = Number(lengthValue);
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(length) || start < 0 || length < 0) {
    warnings.add("A text range has an invalid startOffset or length; that range was skipped.");
    return "";
  }

  const end = start + length;
  if (!Number.isSafeInteger(end) || start > pool.length) {
    warnings.add("A text range points outside the content text pool; that range was skipped.");
    return "";
  }
  if (end > pool.length) {
    warnings.add("A text range extends beyond the content text pool and was clipped.");
    return pool.slice(start);
  }
  return pool.slice(start, end);
}

function inlineText(
  element: import("@udf-js/xml").XmlElement,
  pool: UdfTextPoolView,
  warnings: Set<string>,
  imagePlaceholder: string
): string {
  if (element.name === "image") return imagePlaceholder;

  if (element.name === "content" || element.name === "space" || element.name === "tab") {
    const range = rangeFromPool(element, pool, warnings);
    if (range !== undefined) return range;
    const directText = getXmlText(element);
    if (directText) return directText;
  }

  return getXmlChildren(element)
    .map((child) => inlineText(child, pool, warnings, imagePlaceholder))
    .join("");
}

function removeParagraphTerminator(value: string): string {
  return value.replace(/(?:\r?\n)+$/u, "");
}

function renderParagraph(
  element: import("@udf-js/xml").XmlElement,
  pool: UdfTextPoolView,
  warnings: Set<string>,
  imagePlaceholder: string
): string {
  let text = removeParagraphTerminator(inlineText(element, pool, warnings, imagePlaceholder));
  const isBullet = /^(true|1)$/iu.test(element.attributes.Bulleted ?? "");
  const isNumbered = /^(true|1)$/iu.test(element.attributes.Numbered ?? "");
  if (text && (isBullet || isNumbered)) text = "• " + text;
  return text;
}

function renderTable(
  table: import("@udf-js/xml").XmlElement,
  pool: UdfTextPoolView,
  warnings: Set<string>,
  options: Required<Pick<UdfPlainTextOptions, "tableCellSeparator" | "imagePlaceholder">>
): string {
  const rows = getXmlChildren(table, "row");
  if (rows.length === 0) {
    return getXmlChildren(table)
      .map((child) => renderBlock(child, pool, warnings, options))
      .filter((part) => part.length > 0)
      .join("\n");
  }

  return rows.map((row) => {
    const cells = getXmlChildren(row, "cell");
    return cells.map((cell) => {
      const blocks = getXmlChildren(cell)
        .map((child) => renderBlock(child, pool, warnings, options))
        .filter((part) => part.length > 0);
      if (blocks.length > 0) return blocks.join("\n");

      return inlineText(cell, pool, warnings, options.imagePlaceholder);
    }).join(options.tableCellSeparator);
  }).join("\n");
}

function renderBlock(
  element: import("@udf-js/xml").XmlElement,
  pool: UdfTextPoolView,
  warnings: Set<string>,
  options: Required<Pick<UdfPlainTextOptions, "tableCellSeparator" | "imagePlaceholder">>
): string {
  switch (element.name) {
    case "paragraph":
      return renderParagraph(element, pool, warnings, options.imagePlaceholder);
    case "table":
      return renderTable(element, pool, warnings, options);
    case "image":
      return options.imagePlaceholder;
    case "page-break":
      return "";
    case "header":
    case "footer":
    case "elements":
    case "row":
    case "cell":
      return getXmlChildren(element)
        .map((child) => renderBlock(child, pool, warnings, options))
        .filter((part) => part.length > 0)
        .join("\n");
    case "content":
    case "space":
    case "tab":
      return inlineText(element, pool, warnings, options.imagePlaceholder);
    default:
      return getXmlChildren(element)
        .map((child) => renderBlock(child, pool, warnings, options))
        .filter((part) => part.length > 0)
        .join("\n");
  }
}

/**
 * Creates a readable plain-text view from the UDF shared text pool and its
 * ordered paragraph/table/header/footer references. Character formatting is
 * intentionally omitted; table cells remain distinguishable with separators.
 */
export function extractUdfPlainText(
  document: UdfReadResult,
  options: UdfPlainTextOptions = {}
): UdfPlainTextResult {
  const warnings = new Set<string>();
  const pool = createUdfTextPoolView(
    document.contentTextPool ?? "",
    options.offsetUnit ?? "codePoint"
  );
  const elements = getXmlChild(document.xml.root, "elements");
  if (!elements) {
    return {
      text: "",
      warnings: ["The template has no elements section to render."]
    };
  }

  const renderOptions = {
    tableCellSeparator: options.tableCellSeparator ?? " | ",
    imagePlaceholder: options.imagePlaceholder ?? "[Görsel]"
  };
  const sections: string[] = [];
  const headerParts: string[] = [];
  const footerParts: string[] = [];
  const bodyParts: string[] = [];

  for (const child of getXmlChildren(elements)) {
    if (child.name === "header" || child.name === "footer") {
      if (options.includeHeadersAndFooters === false) continue;
      const value = renderBlock(child, pool, warnings, renderOptions);
      if (value.trim()) {
        const label = child.name === "header" ? "Üst bilgi" : "Alt bilgi";
        const section = label + ":\n" + value;
        if (child.name === "header") headerParts.push(section);
        else footerParts.push(section);
      }
      continue;
    }
    const value = renderBlock(child, pool, warnings, renderOptions);
    if (value.length > 0) bodyParts.push(value);
    else if (child.name === "paragraph") bodyParts.push("");
  }

  sections.push(...headerParts, bodyParts.join("\n"), ...footerParts);
  let text = sections.filter((section) => section.length > 0).join("\n\n");
  text = text.replace(/\r\n?/gu, "\n").replace(/\n{3,}/gu, "\n\n").trim();

  if (
    options.offsetUnit === "utf16" &&
    /[\u{10000}-\u{10FFFF}]/u.test(document.contentTextPool ?? "")
  ) {
    warnings.add("UTF-16 offset compatibility mode is active while the text pool contains supplementary characters; verify the extracted text.");
  }

  return { text, warnings: [...warnings] };
}


export * from "./official-letter.js";

export * from "./page-preview.js";

export * from "./to-core.js";

export type { UdfOffsetUnit } from "./text-pool.js";

export * from "./source-patch.js";
