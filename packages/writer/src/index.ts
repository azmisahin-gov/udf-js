import type { UdfDocument } from "@udf-js/core";

export interface UdfWriterOptions {
  formatId?: string;
  preserveUnknownXml?: boolean;
}

/**
 * Writer contract. A concrete UDF serializer will be implemented only after
 * the package structure, text offsets, and element encodings are verified.
 */
export interface UdfWriter {
  write(document: UdfDocument, options?: UdfWriterOptions): Promise<Uint8Array>;
}
