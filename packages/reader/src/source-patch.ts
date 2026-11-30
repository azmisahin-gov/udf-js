import { writeZipContainer } from "@udf-js/container";
import { escapeCdata, type XmlCdata } from "@udf-js/xml";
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
  /** True only when content.xml contains one direct CDATA node for the whole shared text pool. */
  canPatchTextPoolSafely: boolean;
  limitations: string[];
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
      "Safe text-pool patching requires exactly one direct CDATA node inside the top-level content element."
    );
  } else if (cdata.value !== document.contentTextPool) {
    limitations.push("The parsed CDATA value does not match the Reader's shared text-pool value.");
  }
  if (document.xml.source !== document.originalContentXml) {
    limitations.push("The parsed XML source was changed after reading; the original source cannot be patched safely.");
  }

  return {
    archiveEntries: document.entryInfo.map((entry) => ({ ...entry })),
    opaqueArchiveEntries: opaqueArchiveEntries.map((entry) => ({ ...entry })),
    textPoolLengthCodePoints: Array.from(document.contentTextPool ?? "").length,
    canPatchTextPoolSafely:
      Boolean(cdata) &&
      cdata!.value === document.contentTextPool &&
      document.xml.source === document.originalContentXml,
    limitations
  };
}

/**
 * Applies equal-length edits to the shared UDF text pool while retaining the
 * original content.xml markup and every other archive entry payload.
 *
 * All ranges in content.xml remain valid because each replacement has exactly
 * the same character count as the range it replaces. This does not preserve
 * ZIP compression streams or metadata byte-for-byte; use writeOriginalUdf for
 * an exact no-edit export.
 */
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

  const cdata = getTextPoolCdata(document)!;
  const source = document.originalContentXml;
  const cdataMarkup = source.slice(cdata.startOffset, cdata.endOffset);
  if (!cdataMarkup.startsWith("<![CDATA[") || !cdataMarkup.endsWith("]]>")) {
    throw new Error("The original CDATA source boundaries are inconsistent; refusing to patch.");
  }

  const offsetUnit = options.offsetUnit ?? "codePoint";
  const originalPool = document.contentTextPool ?? "";
  const originalUnits = units(originalPool, offsetUnit);
  const normalized = patches.map((patch, index) => {
    if (!Number.isSafeInteger(patch.startOffset) || patch.startOffset < 0) {
      throw new RangeError("Patch " + index + " has an invalid startOffset.");
    }
    if (!Number.isSafeInteger(patch.length) || patch.length <= 0) {
      throw new RangeError("Patch " + index + " must replace a positive integer length.");
    }
    if (typeof patch.text !== "string") {
      throw new TypeError("Patch " + index + " replacement text must be a string.");
    }
    const end = patch.startOffset + patch.length;
    if (!Number.isSafeInteger(end) || end > originalUnits.length) {
      throw new RangeError("Patch " + index + " extends beyond the original text pool.");
    }
    const replacement = units(patch.text, offsetUnit);
    if (replacement.length !== patch.length) {
      throw new RangeError(
        "Patch " + index + " changes the text-pool length; replacements must be equal-length."
      );
    }
    return { start: patch.startOffset, end, replacement, index };
  }).sort((left, right) => left.start - right.start);

  for (let index = 1; index < normalized.length; index += 1) {
    if (normalized[index]!.start < normalized[index - 1]!.end) {
      throw new Error("Text-pool patches overlap; refusing an ambiguous edit.");
    }
  }

  const updatedUnits = [...originalUnits];
  for (const patch of [...normalized].reverse()) {
    updatedUnits.splice(patch.start, patch.end - patch.start, ...patch.replacement);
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
