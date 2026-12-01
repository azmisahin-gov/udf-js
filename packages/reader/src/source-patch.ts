import { writeZipContainer } from "@udf-js/container";
import { escapeCdata, escapeXmlAttribute, parseXml, type XmlCdata, type XmlElement } from "@udf-js/xml";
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
  const fatalRangeLimitations = rangeInventory.limitations.filter(
    (limitation) => !limitation.startsWith("No startOffset/length text references")
  );
  if (fatalRangeLimitations.length > 0) {
    throw new Error(
      "The source text ranges cannot be safely rebased: " +
      fatalRangeLimitations.join(" ")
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

export interface UdfParagraphStructureOptions {
  /** Insert after this zero-based direct body-paragraph index. Omit to append before the first footer. */
  afterParagraphIndex?: number;
  /** Raw UDF paragraph Alignment code; defaults to 0 without inferring an enum name. */
  alignmentCode?: number;
  /** Offset interpretation. Code points are the default. */
  offsetUnit?: UdfOffsetUnit;
  fontFamily?: string;
  fontSize?: number;
}

function getElementsSection(document: UdfReadResult): XmlElement | undefined {
  const node = document.xml.root.children.find(
    (child) => child.type === "element" && child.name === "elements"
  );
  return node?.type === "element" ? node : undefined;
}

function archiveWithContentXml(document: UdfReadResult, contentXml: string): Uint8Array {
  const entries = Object.create(null) as Record<string, Uint8Array>;
  for (const [path, payload] of Object.entries(document.entries)) {
    entries[path] = new Uint8Array(payload);
  }
  entries["content.xml"] = new TextEncoder().encode(contentXml);
  return writeZipContainer(entries);
}

function collectElementSubtree(root: XmlElement): Set<XmlElement> {
  const result = new Set<XmlElement>();
  const visit = (element: XmlElement): void => {
    result.add(element);
    for (const child of element.children) {
      if (child.type === "element") visit(child);
    }
  };
  visit(root);
  return result;
}

/**
 * Inserts one plain-text paragraph as a direct child of <elements>. The text
 * pool is appended, so existing offsets do not move. This operation does not
 * insert into tables or header/footer sections.
 */
export function insertUdfParagraph(
  document: UdfReadResult,
  text: string,
  options: UdfParagraphStructureOptions = {}
): Uint8Array {
  if (typeof text !== "string" || text.length === 0) {
    throw new TypeError("A non-empty paragraph text is required.");
  }
  if (/[\r\n]/u.test(text)) {
    throw new Error("insertUdfParagraph accepts one paragraph at a time; line breaks are not allowed in text.");
  }
  assertXmlCharacters(text);

  const inventory = inspectUdfSourcePreservation(document);
  if (!inventory.canPatchTextPoolSafely) {
    throw new Error(
      "The source is not eligible for paragraph insertion: " +
      inventory.limitations.join(" ")
    );
  }

  const offsetUnit = options.offsetUnit ?? "codePoint";
  const rangeInventory = collectTextRanges(document, offsetUnit);
  const fatalLimitations = rangeInventory.limitations.filter(
    (limitation) => !limitation.startsWith("No startOffset/length text references")
  );
  if (fatalLimitations.length > 0) {
    throw new Error(
      "Existing text ranges are not valid enough for paragraph insertion: " +
      fatalLimitations.join(" ")
    );
  }

  const elements = getElementsSection(document);
  if (!elements || elements.selfClosing || elements.endTagStart === undefined) {
    throw new Error("A non-empty <elements> section is required for paragraph insertion.");
  }

  const paragraphs = elements.children.filter(
    (node): node is XmlElement => node.type === "element" && node.name === "paragraph"
  );
  let insertAt: number;
  let insertionPrefix = "\n";
  let insertionSuffix = "";

  if (options.afterParagraphIndex !== undefined) {
    const index = options.afterParagraphIndex;
    if (!Number.isSafeInteger(index) || index < 0 || index >= paragraphs.length) {
      throw new RangeError("afterParagraphIndex must identify an existing direct body paragraph.");
    }
    insertAt = paragraphs[index]!.endOffset;
  } else {
    const firstFooter = elements.children.find(
      (node) => node.type === "element" && node.name === "footer"
    );
    insertAt = firstFooter?.startOffset ?? elements.endTagStart;
    insertionSuffix = "\n";
  }

  const alignmentCode = options.alignmentCode ?? 0;
  if (!Number.isSafeInteger(alignmentCode) || alignmentCode < 0 || alignmentCode > 9) {
    throw new RangeError("alignmentCode must be an integer from 0 through 9.");
  }
  const fontFamily = options.fontFamily ?? "Times New Roman";
  if (!fontFamily.trim()) throw new Error("fontFamily must not be empty.");
  assertXmlCharacters(fontFamily);
  const fontSize = options.fontSize ?? 12;
  if (!Number.isFinite(fontSize) || fontSize <= 0 || fontSize > 200) {
    throw new RangeError("fontSize must be greater than 0 and at most 200.");
  }

  const originalPool = document.contentTextPool ?? "";
  const originalUnits = units(originalPool, offsetUnit);
  const paragraphText = text + "\n";
  const paragraphUnits = units(paragraphText, offsetUnit);
  const paragraphXml =
    '<paragraph Alignment="' + alignmentCode + '">' +
    '<content startOffset="' + originalUnits.length +
    '" length="' + paragraphUnits.length +
    '" family="' + escapeXmlAttribute(fontFamily) +
    '" size="' + fontSize + '" />' +
    "</paragraph>";

  const cdata = getTextPoolCdata(document)!;
  const cdataDataStart = cdata.startOffset + "<![CDATA[".length;
  const cdataDataEnd = cdata.endOffset - "]]>".length;
  const patchedXml = applySourceReplacements(document.originalContentXml, [
    {
      start: cdataDataStart,
      end: cdataDataEnd,
      value: escapeCdata(originalPool + paragraphText)
    },
    {
      start: insertAt,
      end: insertAt,
      value: insertionPrefix + paragraphXml + insertionSuffix
    }
  ]);

  return archiveWithContentXml(document, patchedXml);
}

/**
 * Removes one direct body paragraph and the contiguous text-pool span it owns.
 * Remaining source ranges are rebased. Shared/overlapping ranges, gaps in the
 * paragraph's pool allocation, and malformed source references are rejected.
 */
export function removeUdfParagraph(
  document: UdfReadResult,
  paragraphIndex: number,
  options: Pick<UdfParagraphStructureOptions, "offsetUnit"> = {}
): Uint8Array {
  const inventory = inspectUdfSourcePreservation(document);
  if (!inventory.canPatchTextPoolSafely) {
    throw new Error(
      "The source is not eligible for paragraph removal: " +
      inventory.limitations.join(" ")
    );
  }

  const elements = getElementsSection(document);
  if (!elements) throw new Error("The template has no <elements> section.");
  const paragraphs = elements.children.filter(
    (node): node is XmlElement => node.type === "element" && node.name === "paragraph"
  );
  if (!Number.isSafeInteger(paragraphIndex) || paragraphIndex < 0 || paragraphIndex >= paragraphs.length) {
    throw new RangeError("paragraphIndex must identify an existing direct body paragraph.");
  }

  const paragraph = paragraphs[paragraphIndex]!;
  const offsetUnit = options.offsetUnit ?? "codePoint";
  const rangeInventory = collectTextRanges(document, offsetUnit);
  const fatalLimitations = rangeInventory.limitations.filter(
    (limitation) => !limitation.startsWith("No startOffset/length text references")
  );
  if (fatalLimitations.length > 0) {
    throw new Error(
      "Source text references are not valid enough for paragraph removal: " +
      fatalLimitations.join(" ")
    );
  }

  const removedNodes = collectElementSubtree(paragraph);
  const ownRanges = rangeInventory.ranges.filter((range) => removedNodes.has(range.element));
  const sourceAfterRemoval =
    document.originalContentXml.slice(0, paragraph.startOffset) +
    document.originalContentXml.slice(paragraph.endOffset);

  if (ownRanges.length === 0) {
    return archiveWithContentXml(document, sourceAfterRemoval);
  }

  const intervals = ownRanges
    .filter((range) => range.end > range.start)
    .map((range) => ({ start: range.start, end: range.end }))
    .sort((left, right) => left.start - right.start || left.end - right.end);

  if (intervals.length === 0) {
    return archiveWithContentXml(document, sourceAfterRemoval);
  }

  const poolStart = intervals[0]!.start;
  let poolEnd = intervals[0]!.end;
  for (let index = 1; index < intervals.length; index += 1) {
    const interval = intervals[index]!;
    if (interval.start > poolEnd) {
      throw new Error(
        "The paragraph uses non-contiguous text-pool ranges; remove it manually or edit its source structure."
      );
    }
    poolEnd = Math.max(poolEnd, interval.end);
  }

  const sharedOutsideRange = rangeInventory.ranges.some((range) =>
    !removedNodes.has(range.element) &&
    range.end > poolStart &&
    range.start < poolEnd
  );
  if (sharedOutsideRange) {
    throw new Error("The paragraph text is referenced by another XML element; refusing to remove shared text.");
  }

  const modifiedDocument: UdfReadResult = {
    ...document,
    xml: parseXml(sourceAfterRemoval),
    originalContentXml: sourceAfterRemoval
  };
  return writeUdfTextPoolEdits(
    modifiedDocument,
    [{ startOffset: poolStart, deleteLength: poolEnd - poolStart, text: "" }],
    { offsetUnit }
  );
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

export interface UdfTableStructureOptions {
  /** Zero-based direct body table index. */
  tableIndex: number;
  /** Insert after this zero-based row index; defaults to the last row. */
  afterRowIndex?: number;
  /** Insert after this zero-based cell/column index; defaults to the last column. */
  afterCellIndex?: number;
  /** Offset interpretation. Code points are the default. */
  offsetUnit?: UdfOffsetUnit;
}

function assertTableStructureEditable(
  document: UdfReadResult,
  operation: string,
  offsetUnit: UdfOffsetUnit
): void {
  const inventory = inspectUdfSourcePreservation(document);
  if (!inventory.canPatchTextPoolSafely) {
    throw new Error(
      "The source is not eligible for " + operation + ": " +
      inventory.limitations.join(" ")
    );
  }

  const ranges = collectTextRanges(document, offsetUnit);
  const fatal = ranges.limitations.filter(
    (limitation) => !limitation.startsWith("No startOffset/length text references")
  );
  if (fatal.length > 0) {
    throw new Error(
      "Source text references are not valid enough for " + operation + ": " +
      fatal.join(" ")
    );
  }
}

function getDirectBodyTable(document: UdfReadResult, tableIndex: number): XmlElement {
  const elements = getElementsSection(document);
  if (!elements) throw new Error("The template has no <elements> section.");
  const tables = elements.children.filter(
    (node): node is XmlElement => node.type === "element" && node.name === "table"
  );
  if (!Number.isSafeInteger(tableIndex) || tableIndex < 0 || tableIndex >= tables.length) {
    throw new RangeError("tableIndex must identify a direct body table.");
  }
  return tables[tableIndex]!;
}

function getDirectTableRows(table: XmlElement): XmlElement[] {
  return table.children.filter(
    (node): node is XmlElement => node.type === "element" && node.name === "row"
  );
}

function getDirectRowCells(row: XmlElement): XmlElement[] {
  return row.children.filter(
    (node): node is XmlElement => node.type === "element" && node.name === "cell"
  );
}

function assertNoMergedCells(table: XmlElement): void {
  for (const row of getDirectTableRows(table)) {
    for (const cell of getDirectRowCells(row)) {
      const hasSpan = Object.keys(cell.attributes).some((name) => {
        const normalized = name.toLowerCase();
        return normalized === "colspan" || normalized === "rowspan";
      });
      if (hasSpan) {
        throw new Error(
          "This table contains colspan/rowspan cells; structural edits are refused to avoid changing merged-cell geometry."
        );
      }
    }
  }
}

function formatElementStartTag(
  name: string,
  template: XmlElement | undefined,
  excludedAttributes: readonly string[] = []
): string {
  const excluded = new Set(excludedAttributes.map((attribute) => attribute.toLowerCase()));
  const attributes = Object.entries(template?.attributes ?? {})
    .filter(([attribute]) => !excluded.has(attribute.toLowerCase()))
    .map(([attribute, value]) => " " + attribute + '="' + escapeXmlAttribute(value) + '"')
    .join("");
  return "<" + name + attributes + ">";
}

function makeEmptyCellMarkup(template: XmlElement | undefined, startOffset: number): string {
  const cellStart = formatElementStartTag(
    "cell",
    template,
    ["id", "startOffset", "length", "colspan", "rowspan"]
  );
  const paragraphTemplate = template
    ? getXmlElementChildren(template, "paragraph")[0]
    : undefined;
  const paragraphStart = formatElementStartTag("paragraph", paragraphTemplate, ["id", "startOffset", "length"]);
  const contentTemplate = paragraphTemplate
    ? findFirstDescendantElement(paragraphTemplate, "content")
    : undefined;
  const contentAttributes = Object.entries(contentTemplate?.attributes ?? {})
    .filter(([attribute]) => !["id", "startoffset", "length"].includes(attribute.toLowerCase()))
    .map(([attribute, value]) => " " + attribute + '="' + escapeXmlAttribute(value) + '"')
    .join("");
  const content = '<content startOffset="' + startOffset + '" length="1"' +
    contentAttributes + " />";
  return cellStart + paragraphStart + content + "</paragraph></cell>";
}

function getXmlElementChildren(parent: XmlElement, name: string): XmlElement[] {
  return parent.children.filter(
    (node): node is XmlElement => node.type === "element" && node.name === name
  );
}

function findFirstDescendantElement(parent: XmlElement, name: string): XmlElement | undefined {
  for (const child of parent.children) {
    if (child.type !== "element") continue;
    if (child.name === name) return child;
    const nested = findFirstDescendantElement(child, name);
    if (nested) return nested;
  }
  return undefined;
}

function createTextPoolAppendReplacement(
  document: UdfReadResult,
  appended: string
): SourceReplacement {
  const cdata = getTextPoolCdata(document);
  if (!cdata) throw new Error("The source has no editable shared text-pool CDATA section.");
  return {
    start: cdata.startOffset + "<![CDATA[".length,
    end: cdata.endOffset - "]]>".length,
    value: escapeCdata((document.contentTextPool ?? "") + appended)
  };
}

function removeSourceElementsAndOwnedText(
  document: UdfReadResult,
  targets: readonly XmlElement[],
  offsetUnit: UdfOffsetUnit,
  operation: string
): Uint8Array {
  if (targets.length === 0) throw new Error("No source elements were selected for " + operation + ".");
  const rangeInventory = collectTextRanges(document, offsetUnit);
  const fatal = rangeInventory.limitations.filter(
    (limitation) => !limitation.startsWith("No startOffset/length text references")
  );
  if (fatal.length > 0) {
    throw new Error("Source text references cannot be safely rebased: " + fatal.join(" "));
  }

  const removedNodes = new Set<XmlElement>();
  for (const target of targets) {
    for (const node of collectElementSubtree(target)) removedNodes.add(node);
  }

  const sourceAfterRemoval = applySourceReplacements(
    document.originalContentXml,
    targets.map((target) => ({
      start: target.startOffset,
      end: target.endOffset,
      value: ""
    }))
  );

  const ownRanges = rangeInventory.ranges.filter((range) => removedNodes.has(range.element));
  const intervals = ownRanges
    .filter((range) => range.end > range.start)
    .map((range) => ({ start: range.start, end: range.end }))
    .sort((left, right) => left.start - right.start || left.end - right.end);

  if (intervals.length === 0) {
    return archiveWithContentXml(document, sourceAfterRemoval);
  }

  const merged: Array<{ start: number; end: number }> = [];
  for (const interval of intervals) {
    const previous = merged.at(-1);
    if (!previous || interval.start > previous.end) {
      merged.push({ ...interval });
    } else {
      previous.end = Math.max(previous.end, interval.end);
    }
  }

  const sharedOutsideRange = rangeInventory.ranges.some((range) =>
    !removedNodes.has(range.element) &&
    merged.some((interval) => range.end > interval.start && range.start < interval.end)
  );
  if (sharedOutsideRange) {
    throw new Error(
      "The selected table content shares text-pool characters with another XML element; refusing to remove shared text."
    );
  }

  const modifiedDocument: UdfReadResult = {
    ...document,
    xml: parseXml(sourceAfterRemoval),
    originalContentXml: sourceAfterRemoval
  };
  return writeUdfTextPoolEdits(
    modifiedDocument,
    merged.map((interval) => ({
      startOffset: interval.start,
      deleteLength: interval.end - interval.start,
      text: ""
    })),
    { offsetUnit }
  );
}

/**
 * Adds an empty row after a direct body table row. Existing text offsets stay
 * unchanged; one newline character is appended for each new cell so every
 * generated cell has a conventional empty paragraph text reference.
 */
export function insertUdfTableRow(
  document: UdfReadResult,
  options: UdfTableStructureOptions
): Uint8Array {
  const offsetUnit = options.offsetUnit ?? "codePoint";
  assertTableStructureEditable(document, "table-row insertion", offsetUnit);
  const table = getDirectBodyTable(document, options.tableIndex);
  assertNoMergedCells(table);

  const rows = getDirectTableRows(table);
  if (rows.length === 0) throw new Error("The selected table has no rows to use as a structure template.");
  const afterRowIndex = options.afterRowIndex ?? rows.length - 1;
  if (!Number.isSafeInteger(afterRowIndex) || afterRowIndex < 0 || afterRowIndex >= rows.length) {
    throw new RangeError("afterRowIndex must identify an existing row in the selected table.");
  }

  const templateRow = rows[afterRowIndex]!;
  const cells = getDirectRowCells(templateRow);
  if (cells.length === 0) throw new Error("The selected row has no cells to use as a structure template.");

  const nextOffset = units(document.contentTextPool ?? "", offsetUnit).length;
  const newCells = cells.map((cell, index) => makeEmptyCellMarkup(cell, nextOffset + index));
  const rowStart = formatElementStartTag("row", templateRow, ["id", "startOffset", "length"]);
  const newRow = rowStart + newCells.join("") + "</row>";
  const appendedText = "\n".repeat(cells.length);
  const patchedXml = applySourceReplacements(document.originalContentXml, [
    createTextPoolAppendReplacement(document, appendedText),
    { start: templateRow.endOffset, end: templateRow.endOffset, value: "\n" + newRow }
  ]);
  return archiveWithContentXml(document, patchedXml);
}

/**
 * Removes a direct body table row. Text ranges owned by the row are deleted
 * independently, so unrelated cells' text can remain between them in the
 * shared text pool without being discarded.
 */
export function removeUdfTableRow(
  document: UdfReadResult,
  options: UdfTableStructureOptions & { rowIndex: number }
): Uint8Array {
  const offsetUnit = options.offsetUnit ?? "codePoint";
  assertTableStructureEditable(document, "table-row removal", offsetUnit);
  const table = getDirectBodyTable(document, options.tableIndex);
  assertNoMergedCells(table);
  const rows = getDirectTableRows(table);
  if (!Number.isSafeInteger(options.rowIndex) || options.rowIndex < 0 || options.rowIndex >= rows.length) {
    throw new RangeError("rowIndex must identify an existing row in the selected table.");
  }
  if (rows.length <= 1) throw new Error("The last row of a table cannot be removed.");
  return removeSourceElementsAndOwnedText(
    document,
    [rows[options.rowIndex]!],
    offsetUnit,
    "table-row removal"
  );
}

/**
 * Adds a column after the selected column in every direct row. Tables with
 * explicit columnSpans or merged cells are refused because their width/grid
 * semantics cannot be safely inferred from source XML alone.
 */
export function insertUdfTableColumn(
  document: UdfReadResult,
  options: UdfTableStructureOptions
): Uint8Array {
  const offsetUnit = options.offsetUnit ?? "codePoint";
  assertTableStructureEditable(document, "table-column insertion", offsetUnit);
  const table = getDirectBodyTable(document, options.tableIndex);
  assertNoMergedCells(table);
  if (table.attributes.columnSpans !== undefined) {
    throw new Error("This table defines columnSpans; a new column width cannot be inferred safely.");
  }

  const rows = getDirectTableRows(table);
  if (rows.length === 0) throw new Error("The selected table has no rows.");
  const rowCells = rows.map(getDirectRowCells);
  const columnCount = rowCells[0]!.length;
  if (columnCount === 0 || rowCells.some((cells) => cells.length !== columnCount)) {
    throw new Error("Column insertion requires a rectangular table with at least one cell per row.");
  }
  const afterCellIndex = options.afterCellIndex ?? columnCount - 1;
  if (!Number.isSafeInteger(afterCellIndex) || afterCellIndex < 0 || afterCellIndex >= columnCount) {
    throw new RangeError("afterCellIndex must identify an existing column in the selected table.");
  }

  let nextOffset = units(document.contentTextPool ?? "", offsetUnit).length;
  const appendedCells: SourceReplacement[] = [];
  for (const cells of rowCells) {
    const templateCell = cells[afterCellIndex]!;
    const markup = makeEmptyCellMarkup(templateCell, nextOffset);
    appendedCells.push({
      start: templateCell.endOffset,
      end: templateCell.endOffset,
      value: markup
    });
    nextOffset += 1;
  }
  const patchedXml = applySourceReplacements(document.originalContentXml, [
    createTextPoolAppendReplacement(document, "\n".repeat(rows.length)),
    ...appendedCells
  ]);
  return archiveWithContentXml(document, patchedXml);
}

/**
 * Removes a column from every direct row. Disjoint text-pool ranges are
 * removed as separate edits; shared or malformed ranges are rejected.
 */
export function removeUdfTableColumn(
  document: UdfReadResult,
  options: UdfTableStructureOptions & { cellIndex: number }
): Uint8Array {
  const offsetUnit = options.offsetUnit ?? "codePoint";
  assertTableStructureEditable(document, "table-column removal", offsetUnit);
  const table = getDirectBodyTable(document, options.tableIndex);
  assertNoMergedCells(table);
  if (table.attributes.columnSpans !== undefined) {
    throw new Error("This table defines columnSpans; column widths cannot be safely recalculated.");
  }

  const rows = getDirectTableRows(table);
  if (rows.length === 0) throw new Error("The selected table has no rows.");
  const rowCells = rows.map(getDirectRowCells);
  const columnCount = rowCells[0]!.length;
  if (columnCount <= 1 || rowCells.some((cells) => cells.length !== columnCount)) {
    throw new Error("Column removal requires a rectangular table with at least two columns.");
  }
  if (!Number.isSafeInteger(options.cellIndex) || options.cellIndex < 0 || options.cellIndex >= columnCount) {
    throw new RangeError("cellIndex must identify an existing column in the selected table.");
  }

  const targets = rowCells.map((cells) => cells[options.cellIndex]!);
  return removeSourceElementsAndOwnedText(
    document,
    targets,
    offsetUnit,
    "table-column removal"
  );
}

