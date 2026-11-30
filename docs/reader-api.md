# UDF Reader API

The Reader is a source-preserving parser for the ZIP/XML structure currently observed in the supplied UDF 1.8 corpus. It does not yet translate every UDF element into the normalized editor model.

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

The extractor reports invalid or out-of-range offsets instead of throwing. It currently indexes the text pool using JavaScript string offsets (UTF-16 code units); supplementary Unicode offset behavior remains a compatibility question and produces a warning when such characters occur.

## Approximate page preview

`extractUdfPagePreview(result)` creates a structured preview model from observed `content.xml` nodes. It preserves the sequence of paragraphs, nested tables, text ranges, supported character marks, embedded PNG image payloads, page breaks, and separately stored header/footer elements.

```ts
import { extractUdfPagePreview, readUdf } from "@udf-js/reader";

const document = readUdf(new Uint8Array(await file.arrayBuffer()));
const preview = extractUdfPagePreview(document);

console.log(preview.pages);
console.log(preview.pageFormat); // raw source attributes; no unit conversion
console.log(preview.warnings);
```

Character marks are applied only when their values pass conservative checks. Numeric font sizes are shown as point-based approximations in the browser preview. Embedded images are displayed only when their payload has the expected PNG signature and remains within the preview limit; other payloads stay intact in the original archive and appear as placeholders.

The page-format attributes, paragraph alignment codes, indentation, line spacing, and table span/border behavior are preserved or reported, not mapped to final geometry. The browser uses an A4-shaped paper canvas as a visual fallback. This is not exact pagination, an official print layout, or UYAP Editor equivalence. It must not be used to certify a legal filing or its presentation.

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

The Writer package remains a contract only. Do not describe this release as capable of saving modified UDF documents or as fully compatible with all UYAP Editor versions.
