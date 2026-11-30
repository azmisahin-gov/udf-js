import { decodeUtf8, readZipContainer, type ReadContainerOptions } from "@udf-js/container";
import {
  getXmlChild,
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
