import { writeZipContainer } from "@udf-js/container";
import { escapeCdata, type XmlCdata, type XmlElement } from "@udf-js/xml";
import type { UdfReadResult, UdfContainerEntryInfo } from "./index.js";
import type { UdfOffsetUnit } from "./text-pool.js";

export interface UdfTextPoolPatch {
  /** Zero-based offset in the shared text pool. */
  startOffset: number;
  /** Number of original characters replaced, in the selected offset unit. */
  length: number;
  /** Replacement text. Its length must equal `length` in the selected offset unit. */
  text: string;
}

export interface UdfTextPoolEdit {
  /** Zero-based offset in the original shared text pool. */
  startOffset: number;
  /** Number of original characters removed, in the selected offset unit. Use 0 for insertion. */
  deleteLength: number;
  /** Text inserted at startOffset. An empty string deletes without inserting. */
  text: string;
}

export interface UdfTextPoolPatchOptions {
  /** UDF code-point offsets by default; UTF-16 is an explicit compatibility mode. */
  offsetUnit?: UdfOffsetUnit;
}

export interface UdfSourcePreservationInventory {
  /** Every archive entry and its uncompressed byte size. */
  archiveEntries: UdfContainerEntryInfo[];
  /** Entries other than content.xml; their uncompressed payloads are opaque to this Reader. */
  opaqueArchiveEntries: UdfContainerEntryInfo[];
  textPoolLengthCodePoints: number;
  /** True when the shared text pool can be changed without normalizing the XML source. */
  canPatchTextPoolSafely: boolean;
  /** True when all offset/length references can also be rebased for insertions and deletions. */
  canReindexTextPoolSafely: boolean;
  textRangeCount: number;
  limitations: string[];
  reindexLimitations: string[];
}

interface TextRangeReference {
  element: XmlElement;
  start: number;
  end: number;
}

interface MutableTextRange {
  element: XmlElement;
  start: number;
  end: number;
}

interface NormalizedEdit {
  start: number;
  deleteLength: number;
  text: string;
  inserted: string[];
  delta: number;
  index: number;
}

interface SourceReplacement {
  start: number;
  end: number;
  value: string;
}

function getTextPoolCdata(document: UdfReadResult): XmlCdata | undefined {
  const content = document.xml.root.children.find(
    (node) => node.type === "element" && node.name === "content"
  );
  if (!content || content.type !== "element" || content.children.length !== 1) return undefined;
  const child = content.children[0];
  return child?.type === "cdata" ? child : undefined;
}

function units(value: string, offsetUnit: UdfOffsetUnit): string[] {
  return offsetUnit === "utf16" ? value.split("") : Array.from(value);
}

function assertXmlCharacters(value: string): void {
  for (let index = 0; index < value.length; index += 1) {
    const first = value.charCodeAt(index);
    let codePoint = first;
    if (first >= 0xd800 && first <= 0xdbff) {
      const second = value.charCodeAt(index + 1);
      if (!(second >= 0xdc00 && second <= 0xdfff)) {
        throw new Error("Replacement text contains an unpaired high surrogate.");
      }
      codePoint = 0x10000 + ((first - 0xd800) << 10) + (second - 0xdc00);
      index += 1;
    } else if (first >= 0xdc00 && first <= 0xdfff) {
      throw new Error("Replacement text contains an unpaired low surrogate.");
    }

    const valid = codePoint === 0x9 || codePoint === 0xa || codePoint === 0xd ||
      (codePoint >= 0x20 && codePoint <= 0xd7ff) ||
      (codePoint >= 0xe000 && codePoint <= 0xfffd) ||
      (codePoint >= 0x10000 && codePoint <= 0x10ffff);
    if (!valid) throw new Error("Replacement text contains a character forbidden by XML 1.0.");
  }
}

function collectTextRanges(
  document: UdfReadResult,
  offsetUnit: UdfOffsetUnit
): { ranges: TextRangeReference[]; limitations: string[] } {
  const ranges: TextRangeReference[] = [];
  const limitations: string[] = [];
  const poolLength = units(document.contentTextPool ?? "", offsetUnit);

  const visit = (element: XmlElement): void => {
    const hasStart = Object.hasOwn(element.attributes, "startOffset");
    const hasLength = Object.hasOwn(element.attributes, "length");
    if (hasStart || hasLength) {
      if (!hasStart || !hasLength) {
        limitations.push(
          "<" + element.name + "> has only one of startOffset/length; the range cannot be rebased safely."
        );
      } else {
        const start = Number(element.attributes.startOffset);
        const length = Number(element.attributes.length);
        const end = start + length;
        if (
          !Number.isSafeInteger(start) || start < 0 ||
          !Number.isSafeInteger(length) || length < 0 ||
          !Number.isSafeInteger(end) || end > poolLength.length
        ) {
          limitations.push(
            "<" + element.name + "> has an invalid or out-of-range text reference."
          );
        } else {
          ranges.push({ element, start, end });
        }
      }
    }

    for (const child of element.children) {
      if (child.type === "element") visit(child);
    }
  };

  visit(document.xml.root);
  if (ranges.length === 0) {
    limitations.push("No startOffset/length text references were found in content.xml.");
  }
  return { ranges, limitations };
}

/**
 * Describes what the source-aware patch path can retain without normalizing
 * the original XML tree. Non-content archive entries are preserved as opaque
 * uncompressed payloads when a patched ZIP is written.
 */
export function inspectUdfSourcePreservation(
  document: UdfReadResult
): UdfSourcePreservationInventory {
  const opaqueArchiveEntries = document.entryInfo.filter((entry) => entry.path !== "content.xml");
  const limitations: string[] = [];
  const cdata = getTextPoolCdata(document);

  if (!cdata) {
    limitations.push(
      "Safe text-pool editing requires exactly one direct CDATA node inside the top-level content element."
    );
  } else if (cdata.value !== document.contentTextPool) {
    limitations.push("The parsed CDATA value does not match the Reader's shared text-pool value.");
  }
  if (document.xml.source !== document.originalContentXml) {
    limitations.push("The parsed XML source was changed after reading; the original source cannot be patched safely.");
  }

  const rangeInventory = collectTextRanges(document, "codePoint");
  const canPatchTextPoolSafely =
    Boolean(cdata) &&
    cdata!.value === document.contentTextPool &&
    document.xml.source === document.originalContentXml;
  const reindexLimitations = [...rangeInventory.limitations];
  if (!canPatchTextPoolSafely) reindexLimitations.unshift(...limitations);

  return {
    archiveEntries: document.entryInfo.map((entry) => ({ ...entry })),
    opaqueArchiveEntries: opaqueArchiveEntries.map((entry) => ({ ...entry })),
    textPoolLengthCodePoints: Array.from(document.contentTextPool ?? "").length,
    canPatchTextPoolSafely,
    canReindexTextPoolSafely: canPatchTextPoolSafely && reindexLimitations.length === 0,
    textRangeCount: rangeInventory.ranges.length,
    limitations,
    reindexLimitations
  };
}

function normalizeEdits(
  edits: readonly UdfTextPoolEdit[],
  originalUnits: string[],
  offsetUnit: UdfOffsetUnit
): NormalizedEdit[] {
  const normalized = edits.map((edit, index) => {
    if (!Number.isSafeInteger(edit.startOffset) || edit.startOffset < 0) {
      throw new RangeError("Edit " + index + " has an invalid startOffset.");
    }
    if (!Number.isSafeInteger(edit.deleteLength) || edit.deleteLength < 0) {
      throw new RangeError("Edit " + index + " has an invalid deleteLength.");
    }
    if (typeof edit.text !== "string") {
      throw new TypeError("Edit " + index + " replacement text must be a string.");
    }
    const end = edit.startOffset + edit.deleteLength;
    if (!Number.isSafeInteger(end) || end > originalUnits.length) {
      throw new RangeError("Edit " + index + " extends beyond the original text pool.");
    }
    const inserted = units(edit.text, offsetUnit);
    assertXmlCharacters(edit.text);
    return {
      start: edit.startOffset,
      deleteLength: edit.deleteLength,
      text: edit.text,
      inserted,
      delta: inserted.length - edit.deleteLength,
      index
    };
  }).sort((left, right) => left.start - right.start);

  for (let index = 1; index < normalized.length; index += 1) {
    const previous = normalized[index - 1]!;
    const current = normalized[index]!;
    if (
      current.start === previous.start ||
      current.start < previous.start + previous.deleteLength
    ) {
      throw new Error("Text-pool edits overlap or share an ambiguous insertion point.");
    }
  }
  return normalized;
}

function rebaseRanges(
  references: TextRangeReference[],
  edits: NormalizedEdit[]
): MutableTextRange[] {
  const ranges = references.map((range) => ({
    element: range.element,
    start: range.start,
    end: range.end
  }));

  let deltaBefore = 0;
  for (const edit of edits) {
    const start = edit.start + deltaBefore;
    const end = start + edit.deleteLength;

    if (edit.deleteLength === 0) {
      const hasRightOwner = ranges.some((range) => range.start === start);
      let insertedIsReferenced = false;

      for (const range of ranges) {
        if (range.start === start) {
          range.end += edit.inserted.length;
          insertedIsReferenced = true;
        } else if (range.start < start && start < range.end) {
          range.end += edit.inserted.length;
          insertedIsReferenced = true;
        } else if (range.start > start) {
          range.start += edit.inserted.length;
          range.end += edit.inserted.length;
        } else if (range.end === start && !hasRightOwner) {
          range.end += edit.inserted.length;
          insertedIsReferenced = true;
        }
      }

      if (edit.inserted.length > 0 && !insertedIsReferenced) {
        throw new Error(
          "Inserted text would not be covered by a source text range; refusing to create invisible text."
        );
      }
    } else {
      let replacementIsReferenced = false;
      for (const range of ranges) {
        if (range.end <= start) {
          continue;
        }
        if (range.start >= end) {
          range.start += edit.delta;
          range.end += edit.delta;
          continue;
        }
        if (range.start <= start && range.end >= end) {
          range.end += edit.delta;
          replacementIsReferenced = true;
          continue;
        }
        if (range.start >= start && range.end <= end) {
          throw new Error(
            "An edit would remove or replace only part of a referenced source range; edit complete ranges instead."
          );
        }
        throw new Error(
          "An edit crosses a source text-range boundary; split the edit at that boundary."
        );
      }

      if (edit.inserted.length > 0 && !replacementIsReferenced) {
        throw new Error(
          "Replacement text would not be covered by a source text range; refusing to create invisible text."
        );
      }
    }

    deltaBefore += edit.delta;
  }

  return ranges;
}

/**
 * Locates raw attribute value spans in one original start tag. This scanner
 * intentionally does not serialize XML, preserving quote style and spacing.
 */
function getAttributeSpans(
  source: string,
  element: XmlElement
): Map<string, { start: number; end: number }> {
  const tag = source.slice(element.startOffset, element.startTagEnd);
  const spans = new Map<string, { start: number; end: number }>();
  let position = 1;

  const isSpace = (character: string): boolean => /\s/u.test(character);
  const isNameStart = (character: string): boolean => /[A-Za-z_:]/u.test(character);
  const isNameContinue = (character: string): boolean => /[A-Za-z0-9_.:-]/u.test(character);

  while (position < tag.length && isSpace(tag[position] ?? "")) position += 1;
  if (!isNameStart(tag[position] ?? "")) throw new Error("Unable to locate XML element name in source.");
  while (position < tag.length && isNameContinue(tag[position] ?? "")) position += 1;

  while (position < tag.length) {
    while (position < tag.length && isSpace(tag[position] ?? "")) position += 1;
    if (tag[position] === ">" || tag.startsWith("/>", position)) break;

    const nameStart = position;
    if (!isNameStart(tag[position] ?? "")) {
      throw new Error("Unable to scan an XML attribute in the original source.");
    }
    position += 1;
    while (position < tag.length && isNameContinue(tag[position] ?? "")) position += 1;
    const name = tag.slice(nameStart, position);

    while (position < tag.length && isSpace(tag[position] ?? "")) position += 1;
    if (tag[position] !== "=") throw new Error("Malformed attribute in original XML source.");
    position += 1;
    while (position < tag.length && isSpace(tag[position] ?? "")) position += 1;

    const quote = tag[position];
    if (quote !== "\"" && quote !== "'") throw new Error("Unquoted attribute in original XML source.");
    position += 1;
    const valueStart = position;
    const valueEnd = tag.indexOf(quote, position);
    if (valueEnd < 0) throw new Error("Unterminated attribute in original XML source.");
    spans.set(name, {
      start: element.startOffset + valueStart,
      end: element.startOffset + valueEnd
    });
    position = valueEnd + 1;
  }

  return spans;
}

function applySourceReplacements(source: string, replacements: SourceReplacement[]): string {
  const sorted = [...replacements].sort((left, right) => right.start - left.start);
  let result = source;
  let lastStart = Number.POSITIVE_INFINITY;

  for (const replacement of sorted) {
    if (
      !Number.isSafeInteger(replacement.start) ||
      !Number.isSafeInteger(replacement.end) ||
      replacement.start < 0 ||
      replacement.end < replacement.start ||
      replacement.end > source.length ||
      replacement.end > lastStart
    ) {
      throw new Error("Source patch locations overlap or are outside the original XML.");
    }
    result = result.slice(0, replacement.start) + replacement.value + result.slice(replacement.end);
    lastStart = replacement.start;
  }
  return result;
}

/**
 * Applies insertions, deletions, and replacements to the shared text pool.
 * Every startOffset/length pair in content.xml is rebased. Only a whole
 * referenced range may be replaced; edits that cross a range boundary or
 * invalidate a nested/overlapping reference are rejected.
 *
 * The original XML markup is patched in place, and all other archive entry
 * payloads are retained byte-for-byte after decompression. ZIP compression
 * streams and timestamps are regenerated.
 */
export function writeUdfTextPoolEdits(
  document: UdfReadResult,
  edits: readonly UdfTextPoolEdit[],
  options: UdfTextPoolPatchOptions = {}
): Uint8Array {
  if (edits.length === 0) return new Uint8Array(document.originalBytes);

  const inventory = inspectUdfSourcePreservation(document);
  if (!inventory.canPatchTextPoolSafely) {
    throw new Error(
      "The source is not eligible for safe text-pool editing: " +
      inventory.limitations.join(" ")
    );
  }

  const offsetUnit = options.offsetUnit ?? "codePoint";
  const rangeInventory = collectTextRanges(document, offsetUnit);
  if (rangeInventory.limitations.length > 0) {
    throw new Error(
      "The source text ranges cannot be safely rebased: " +
      rangeInventory.limitations.join(" ")
    );
  }

  const cdata = getTextPoolCdata(document)!;
  const source = document.originalContentXml;
  const cdataMarkup = source.slice(cdata.startOffset, cdata.endOffset);
  if (!cdataMarkup.startsWith("<![CDATA[") || !cdataMarkup.endsWith("]]>")) {
    throw new Error("The original CDATA source boundaries are inconsistent; refusing to edit.");
  }

  const originalPool = document.contentTextPool ?? "";
  const originalUnits = units(originalPool, offsetUnit);
  const normalized = normalizeEdits(edits, originalUnits, offsetUnit);
  const rebasedRanges = rebaseRanges(rangeInventory.ranges, normalized);

  const updatedUnits = [...originalUnits];
  for (const edit of [...normalized].reverse()) {
    updatedUnits.splice(edit.start, edit.deleteLength, ...edit.inserted);
  }
  const updatedPool = updatedUnits.join("");
  assertXmlCharacters(updatedPool);

  const replacements: SourceReplacement[] = [];
  const cdataDataStart = cdata.startOffset + "<![CDATA[".length;
  const cdataDataEnd = cdata.endOffset - "]]>".length;
  replacements.push({
    start: cdataDataStart,
    end: cdataDataEnd,
    value: escapeCdata(updatedPool)
  });

  for (const range of rebasedRanges) {
    const original = rangeInventory.ranges.find((entry) => entry.element === range.element)!;
    const nextLength = range.end - range.start;
    if (range.start === original.start && nextLength === original.end - original.start) continue;

    const spans = getAttributeSpans(source, range.element);
    const startSpan = spans.get("startOffset");
    const lengthSpan = spans.get("length");
    if (!startSpan || !lengthSpan) {
      throw new Error(
        "Unable to locate source startOffset/length attributes for <" + range.element.name + ">."
      );
    }

    if (range.start !== original.start) {
      replacements.push({ ...startSpan, value: String(range.start) });
    }
    if (nextLength !== original.end - original.start) {
      replacements.push({ ...lengthSpan, value: String(nextLength) });
    }
  }

  const patchedXml = applySourceReplacements(source, replacements);
  const archiveEntries = Object.create(null) as Record<string, Uint8Array>;
  for (const [path, payload] of Object.entries(document.entries)) {
    archiveEntries[path] = new Uint8Array(payload);
  }
  archiveEntries["content.xml"] = new TextEncoder().encode(patchedXml);
  return writeZipContainer(archiveEntries);
}

/** Compatibility API for equal-length replacements (no offset rebasing is needed). */
export function writeUdfTextPoolPatches(
  document: UdfReadResult,
  patches: readonly UdfTextPoolPatch[],
  options: UdfTextPoolPatchOptions = {}
): Uint8Array {
  if (patches.length === 0) return new Uint8Array(document.originalBytes);

  const inventory = inspectUdfSourcePreservation(document);
  if (!inventory.canPatchTextPoolSafely) {
    throw new Error(
      "The source is not eligible for safe text-pool patching: " +
      inventory.limitations.join(" ")
    );
  }

  const offsetUnit = options.offsetUnit ?? "codePoint";
  const originalUnits = units(document.contentTextPool ?? "", offsetUnit);
  const edits = normalizeEdits(
    patches.map((patch) => ({
      startOffset: patch.startOffset,
      deleteLength: patch.length,
      text: patch.text
    })),
    originalUnits,
    offsetUnit
  );
  if (edits.some((edit) => edit.delta !== 0)) {
    throw new RangeError(
      "An equal-length replacement is required here. Use writeUdfTextPoolEdits for insertions and deletions."
    );
  }

  const cdata = getTextPoolCdata(document)!;
  const source = document.originalContentXml;
  const cdataMarkup = source.slice(cdata.startOffset, cdata.endOffset);
  if (!cdataMarkup.startsWith("<![CDATA[") || !cdataMarkup.endsWith("]]>")) {
    throw new Error("The original CDATA source boundaries are inconsistent; refusing to patch.");
  }

  const updatedUnits = [...originalUnits];
  for (const edit of [...edits].reverse()) {
    updatedUnits.splice(edit.start, edit.deleteLength, ...edit.inserted);
  }
  const updatedPool = updatedUnits.join("");
  assertXmlCharacters(updatedPool);

  const dataStart = cdata.startOffset + "<![CDATA[".length;
  const dataEnd = cdata.endOffset - "]]>".length;
  const patchedXml =
    source.slice(0, dataStart) +
    escapeCdata(updatedPool) +
    source.slice(dataEnd);

  const archiveEntries = Object.create(null) as Record<string, Uint8Array>;
  for (const [path, payload] of Object.entries(document.entries)) {
    archiveEntries[path] = new Uint8Array(payload);
  }
  archiveEntries["content.xml"] = new TextEncoder().encode(patchedXml);
  return writeZipContainer(archiveEntries);
}
