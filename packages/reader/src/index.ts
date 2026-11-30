import { decodeUtf8, readZipContainer } from "@udf-js/container";

export interface UdfContainerInspection {
  container: "zip";
  entries: Array<{ path: string; size: number }>;
  contentXml?: string;
  semanticParsing: "not-yet-implemented";
}

/**
 * Inspects a ZIP candidate and extracts content.xml when present.
 * This is not a complete UDF reader; the official package profile and XML
 * mapping still require representative files produced by the official editor.
 */
export function inspectUdfContainer(input: Uint8Array): UdfContainerInspection {
  const entries = readZipContainer(input);
  const content = entries["content.xml"];

  return {
    container: "zip",
    entries: Object.entries(entries)
      .map(([path, data]) => ({ path, size: data.byteLength }))
      .sort((a, b) => a.path.localeCompare(b.path)),
    ...(content ? { contentXml: decodeUtf8(content) } : {}),
    semanticParsing: "not-yet-implemented"
  };
}
