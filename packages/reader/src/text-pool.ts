export type UdfOffsetUnit = "codePoint" | "utf16";

export interface UdfTextPoolView {
  readonly length: number;
  slice(start: number, end?: number): string;
}

/**
 * Creates an accessor whose positions match UDF's character offsets.
 * Independent UDF parser/writer implementations use Unicode code-point
 * indexing. UTF-16 indexing remains available for compatibility experiments.
 */
export function createUdfTextPoolView(
  value: string,
  offsetUnit: UdfOffsetUnit = "codePoint"
): UdfTextPoolView {
  if (offsetUnit === "utf16") {
    return {
      length: value.length,
      slice: (start, end = value.length) => value.slice(start, end)
    };
  }

  const codePoints = Array.from(value);
  return {
    length: codePoints.length,
    slice: (start, end = codePoints.length) => codePoints.slice(start, end).join("")
  };
}
