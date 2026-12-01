# UDF Reader API

The Reader is a source-preserving parser for the ZIP/XML structure currently observed in the supplied UDF 1.8 corpus. A guarded adapter maps a limited supported subset into the normalized core model; it does not claim a lossless source-to-model conversion.

## Read a file

```ts
import { extractUdfPlainText, readUdf, writeOriginalUdf } from "@udf-js/reader";

const input = new Uint8Array(await file.arrayBuffer());
const result = readUdf(input);

console.log(result.formatId);
console.log(result.entryInfo);
console.log(result.contentTextPool);

// Readable text: paragraphs in order, table cells separated by " | ".
const plainText = extractUdfPlainText(result);
console.log(plainText.text);

// Safe no-edit export: returns a copy of the exact original ZIP bytes.
const original = writeOriginalUdf(result);
```


## Readable plain-text extraction

`extractUdfPlainText(result)` resolves each paragraph's `startOffset` and `length` against the shared text pool, then walks document elements in order. Paragraph boundaries become line breaks; table cells are separated by ` | `; nested tables are traversed recursively; images become `[Görsel]` markers. Text stored in header/footer blocks is shown under a separate label before/after the body. Character formatting is omitted for a readable plain-text view.

Options:

- `includeHeadersAndFooters: false` omits separately stored header/footer text.
- `tableCellSeparator: " | "` changes the cell separator.
- `imagePlaceholder: "[Görsel]"` changes the placeholder for image objects.

The extractor reports invalid or out-of-range offsets instead of throwing. By default, `startOffset` and `length` use Unicode code-point indexing (`Array.from(text)` semantics), matching independent UDF parser/writer implementations. Pass `offsetUnit: "utf16"` only as an explicit compatibility override for files that require JavaScript UTF-16 code-unit indexing. The override emits a warning when supplementary characters are present.

## Guarded conversion to the core model

`convertUdfToDocument(result)` maps the supported subset of the source preview into `UdfDocument`: common A4 page geometry including header/footer offsets, page header/footer blocks, paragraph alignment/indentation/spacing and raw TabSet codes, explicit tab runs, rich text marks, page breaks, recursive tables with column widths, row heights, cell spans/alignment/fills/per-edge borders, raw header/footer attributes including page-number settings, and embedded PNG/JPEG/GIF assets.

The default call is deliberately conservative. If the converter detects a structure or property that the core model cannot represent, it returns an `issues` list and does not return `document`. Review the paths and messages, then explicitly opt in to a lossy normalized copy only when that is acceptable:

```ts
import { convertUdfToDocument, readUdf } from "@udf-js/reader";

const source = readUdf(new Uint8Array(await file.arrayBuffer()));
const conversion = convertUdfToDocument(source);

if (!conversion.document) {
  console.table(conversion.issues);
  // Decide whether a normalized copy may intentionally omit these features.
}

const approved = convertUdfToDocument(source, { allowLossy: true });
if (approved.document) {
  // This model is a derivative, not a lossless representation of the source.
  console.log(approved.document.blocks);
}
```

`allowLossy: true` is an explicit acknowledgement, not a declaration that the conversion is safe for legal or operational use. Issues cover examples such as invalid or unrecognized TabSet values, list markers, inline-image placement, multiple conditional header/footer sections, unknown XML nodes/attributes, approximated page settings, and opaque archive entries outside `content.xml`. Literal tab nodes, numeric tab-stop codes, raw page-number settings, page sections, paragraph spacing/indentation, common text marks, table column widths, row heights, cell fills, alignment and independent border edges are represented in the normalized model. The renderer shows page-number placeholders only; it does not calculate page counts. Blocking structural errors still prevent a model from being returned.

The result always reports `lossless: false`. The original `UdfReadResult` remains unchanged and retains the exact source bytes. Use `writeOriginalUdf(source)` for exact no-edit preservation. Do not replace it with a Writer output unless the lossy issue list has been reviewed and the resulting file has been separately verified in the official editor.

## Approximate page preview

`extractUdfPagePreview(result)` creates a structured preview model from observed `content.xml` nodes. It preserves the sequence of paragraphs, nested tables, text ranges, supported character marks, embedded PNG/JPEG/GIF images, page breaks, and separately stored header/footer elements. It resolves a matching `<style name="...">` when the `elements` resolver names that style.

```ts
import { extractUdfPagePreview, readUdf } from "@udf-js/reader";

const document = readUdf(new Uint8Array(await file.arrayBuffer()));
const preview = extractUdfPagePreview(document);

console.log(preview.pages);
console.log(preview.pageFormat); // raw source attributes; no unit conversion
console.log(preview.warnings);
```

Character marks are applied only when their values pass conservative checks. Numeric font sizes, image dimensions, margins, row heights, and table column spans are interpreted as point-like preview values. The common alignment codes (`0=left`, `1=center`, `2=right`, `3=justify`), A4 page identifier (`mediaSizeName="1"`), and orientation (`0=landscape`, `1=portrait`) are mapped for display. Signed/unsigned ARGB integer colors are converted to CSS colors. List markers include the common bullet and number-type names. Embedded images are displayed only when their PNG/JPEG/GIF signature is recognized and their payload is within the preview limit; other payloads stay intact in the original archive and appear as placeholders.

Only A4 has a page-size mapping in this version. Unknown page sizes fall back to an A4-shaped canvas with a warning. The preview does not implement full pagination, exact tab stops, all page-number fields, every border/merge combination, or all UYAP-specific style resolution. The mappings above are cross-checked against independent community implementations, not an official UYAP schema. This is not exact pagination, an official print layout, or UYAP Editor equivalence. It must not be used to certify a legal filing or its presentation.

## Heuristic official-letter analysis

`analyzeOfficialLetter(text)` accepts the readable text returned by `extractUdfPlainText(result)` and groups lines into likely fields: institutional heading, recipient, date, number, subject, reference, body, signature, attachments, and distribution. The result includes section line numbers, detected signals, and a low/medium/high confidence indicator.

```ts
import { analyzeOfficialLetter, extractUdfPlainText, readUdf } from "@udf-js/reader";

const document = readUdf(new Uint8Array(await file.arrayBuffer()));
const readable = extractUdfPlainText(document);
const analysis = analyzeOfficialLetter(readable.text);

if (analysis.isLikelyOfficialLetter) {
  console.log(analysis.sections);
} else {
  // Keep using the full readable text; do not force an uncertain classification.
  console.log(readable.text);
}
```

The detector uses text cues and conservative heuristics. Unknown lines remain in the body. A likely classification requires both a heading/recipient signal and a number/subject signal. The browser inspector always keeps the full plain-text view available alongside the grouped view.

This is not a legal-compliance validator, a definitive document-type classifier, or proof of compliance with the Regulation on Procedures and Principles to be Applied in Official Correspondence. It does not change the UDF XML or infer missing fields. Verify the actual document and its applicable rules before use.

## Result fields

- `formatId`: the root template's `format_id` attribute, when present.
- `contentTextPool`: direct text and CDATA inside the top-level `content` element.
- `xml`: a generic XML tree for `content.xml`; unknown tags, attributes, comments, and CDATA nodes remain represented.
- `originalContentXml`: the original decoded UTF-8 XML source.
- `entries`: copied, opaque payloads for every archive entry, including files the reader does not interpret.
- `entryInfo`: archive entry names and uncompressed byte sizes.
- `originalBytes`: a separate copy of the full original UDF archive.
- `warnings`: non-fatal structural observations such as a missing text-pool element.

XML helper functions are exported from `@udf-js/xml`, including `getXmlChild`, `getXmlChildren`, and `getXmlText`. The XML document stores node source offsets; `serializeXmlDocument` returns the original source without pretty-printing.

## Safety defaults

| Layer | Default limit / behavior |
| --- | --- |
| Compressed ZIP input | 25 MiB |
| Declared total uncompressed ZIP size | 100 MiB |
| Archive entries | 10,000 |
| XML source | 20 MiB |
| XML nodes | 250,000 |
| XML nesting | 256 levels |
| ZIP compression | Stored and Deflate |
| ZIP64 | Rejected |
| Encrypted entries | Rejected |
| Duplicate or unsafe paths | Rejected |
| XML DTD / external entity declarations | Rejected |
| Custom XML entities | Rejected |

The ZIP central directory is checked before entry extraction. As with any in-process decompressor, callers should still apply their own resource constraints when accepting untrusted files in high-risk environments.

The reader parses `content.xml` only. A `documentproperties.xml` entry is retained as opaque bytes; it is not parsed or resolved. This is intentional because one supplied file contains a Java-properties-style DOCTYPE in that separate metadata entry.

## Exact preservation versus writing

`writeOriginalUdf(result)` returns the original archive bytes unchanged. It is a no-edit preservation path, not a modified-document serializer.

The current evidence does not yet settle UDF text offset units, inclusive/exclusive range boundaries, all page-format units, or enum meanings. Therefore the Reader keeps the XML tree intact instead of mapping ambiguous fields into editable text runs or table layouts.

The Writer can serialize supported normalized A4 documents, including raw page-number attributes and TabSet codes, but it cannot re-emit the original source tree or unknown archive entries. It rejects independently styled cell borders when the UDF cell schema's shared border style and edge mask cannot represent them. The guarded adapter is not a lossless editing bridge, and no claim is made that output will work in every UYAP Editor version.

## Source-aware, equal-length text edits

A source-preservation inventory and a narrowly scoped patch writer are available:

```ts
import {
  inspectUdfSourcePreservation,
  readUdf,
  writeUdfTextPoolPatches
} from "@udf-js/reader";

const source = readUdf(new Uint8Array(await file.arrayBuffer()));
const inventory = inspectUdfSourcePreservation(source);

if (inventory.canPatchTextPoolSafely) {
  const edited = writeUdfTextPoolPatches(source, [
    { startOffset: 0, length: 5, text: "Yeni!" }
  ]);
}
```

This patch path is intentionally strict. It currently requires exactly one direct CDATA node to hold the complete shared text pool in the top-level `content` element. Each replacement must have exactly the same length as the replaced range (Unicode code points by default), so all existing `startOffset`/`length` references remain valid. Overlapping, out-of-range, malformed, and length-changing edits are rejected.

The writer patches only the CDATA payload in the original `content.xml` source string. Comments, whitespace, unknown XML elements, attributes, and other source markup are not parsed and regenerated. All other ZIP entry payloads are carried forward unchanged as uncompressed bytes. The ZIP container itself is rebuilt, so compressed streams, entry timestamps, and container metadata are not byte-identical. An empty patch list returns the exact original archive bytes; use `writeOriginalUdf(source)` for exact no-edit export.

This is not yet a general rich-text or structural editor. It does not insert or delete text, relocate ranges, rewrite paragraph/table structure, or guarantee patchability for every observed UDF layout. For those cases, keep the original source unchanged and do not route it through the normalized Writer.

## Source-aware insertions, deletions, and offset rebasing

The source patch API also supports variable-length edits through `writeUdfTextPoolEdits`. Each edit uses coordinates in the original text pool:

```ts
import { readUdf, writeUdfTextPoolEdits } from "@udf-js/reader";

const source = readUdf(fileBytes);
const edited = writeUdfTextPoolEdits(source, [
  // Insert an exclamation mark at original code-point offset 5.
  { startOffset: 5, deleteLength: 0, text: "!" },
  // Delete two original code points at offset 12.
  { startOffset: 12, deleteLength: 2, text: "" }
]);
```

The Writer rebases every `startOffset`/`length` pair in `content.xml` and patches the numeric attribute values into their original XML start tags. It retains comments, unknown elements, attribute quoting/spacing, and other markup. `inspectUdfSourcePreservation(source).canReindexTextPoolSafely` reports whether the XML contains a single editable text-pool CDATA section and only valid, complete, in-range text references.

A replacement must cover one or more complete referenced ranges, or be contained inside a range. Insertion is attached to a containing range, the following range at a boundary, or the preceding range when there is no following range. All downstream ranges are shifted by the length delta. Edits that cross a range boundary, remove only part of another referenced range, create unreferenced inserted text, or overlap/share an ambiguous insertion position are rejected. If any element has only one of `startOffset`/`length`, a non-numeric range, or a range outside the original pool, variable-length editing is disabled.

All edit offsets refer to the original pool, not the progressively edited result. Offsets use Unicode code points by default. `{ offsetUnit: "utf16" }` remains available only for known files that use JavaScript UTF-16 code-unit offsets. Do not choose that option without validating the source file's offset convention.

The web editor computes a character-level diff for modest text pools and a bounded prefix/suffix edit for larger pools. The source writer remains authoritative: it rejects edits that cannot be safely reconciled with the source ranges. Browser text areas normalize carriage returns, so files whose text pool contains CR characters are read-only in the web editor; callers can still use the API with a carefully constructed edit plan.

This adds safe text-pool editing, not arbitrary structural XML editing. Moving images, changing formatting nodes, or editing nested tables and header/footer structures still requires dedicated source-node operations and is not supported by this API. The original `UdfReadResult` is never mutated. All other ZIP entry payloads are retained as uncompressed bytes, but the ZIP container is recompressed and its metadata is not preserved byte-for-byte.

## Source-preserving body paragraph operations

Two deliberately narrow structural helpers are also available:

```ts
import { insertUdfParagraph, removeUdfParagraph, readUdf } from "@udf-js/reader";

const source = readUdf(fileBytes);

// Add one plain-text body paragraph at the end of the body (before a footer).
const withParagraph = insertUdfParagraph(source, "Yeni paragraf");

// Remove the first direct body <paragraph> and its exclusively owned text span.
const withoutParagraph = removeUdfParagraph(source, 0);
```

`insertUdfParagraph` appends text plus a paragraph terminator to the shared CDATA pool and adds one direct `<paragraph>` child under `<elements>`. Existing offsets do not move. Pass `afterParagraphIndex` to place the new paragraph immediately after a direct body paragraph. The default placement is before the first direct footer; otherwise it appends at the end of `<elements>`. A single paragraph string cannot contain CR or LF. Alignment is kept as a raw numeric code (default `0`); this helper does not interpret or change the UDF enum.

`removeUdfParagraph` removes a direct body paragraph and deletes its owned text-pool allocation when the paragraph's referenced ranges form one contiguous span. Remaining references are rebased. It refuses to remove text shared by any other XML element, references with gaps, malformed ranges, nested/indirect paragraphs, table rows/cells, or header/footer paragraphs. Empty paragraphs with no text-pool ranges can be removed without changing the pool.

These helpers preserve the original XML outside the targeted paragraph and CDATA/offset values, and retain other ZIP entry payloads. They do not offer general formatting edits, paragraph reordering, images, conditional header/footer changes, or arbitrary XML-node insertion. The ZIP container is recompressed. Verify the generated file in the target UYAP Editor version before operational use.

## Source-preserving table row and column operations

The Reader includes narrow table structure operations for direct body tables:

```ts
import {
  insertUdfTableRow,
  removeUdfTableRow,
  insertUdfTableColumn,
  removeUdfTableColumn,
  readUdf
} from "@udf-js/reader";

const source = readUdf(fileBytes);

// Add an empty row after the first row, using its row/cell attributes as templates.
const withRow = insertUdfTableRow(source, {
  tableIndex: 0,
  afterRowIndex: 0
});

// Add an empty column after the first column in every row.
const withColumn = insertUdfTableColumn(source, {
  tableIndex: 0,
  afterCellIndex: 0
});

// Remove a row or a column, including its exclusively owned text references.
const withoutRow = removeUdfTableRow(source, { tableIndex: 0, rowIndex: 1 });
const withoutColumn = removeUdfTableColumn(source, { tableIndex: 0, cellIndex: 1 });
```

Table indexes refer only to direct `<table>` children of `<elements>`; row and column indexes are zero-based. New cells inherit basic cell, paragraph, and content attributes from the selected template cell, but their text is empty. One newline is appended per new cell and referenced by a one-character content range, so existing offsets do not move. A new row uses the cell count and row attributes of the selected row. A new column is inserted in every row.

Removal deletes the target XML node(s) and independently removes the referenced text-pool intervals owned by those nodes. Other ranges are rebased through `writeUdfTextPoolEdits`. If any removed text is also referenced outside the selected row/cells, the operation is rejected. The Reader also rejects malformed text references, merged cells using `colspan`/`rowspan`, non-rectangular tables for column operations, a last remaining row/column, and column edits when the table has explicit `columnSpans` widths. These limitations avoid guessing at table geometry.

Only direct body tables and their direct rows/cells are targeted; nested tables, headers, footers, and arbitrary XML nodes are not edited. The source XML outside the targeted nodes and text-pool values remains intact, and opaque ZIP entry payloads are retained. The ZIP container itself is recompressed. The web editor exposes these operations as separate downloads; reopen the newly downloaded file before applying another structural edit. UDF applications can interpret table details differently, so validate output in the target UYAP Editor version before operational use.
