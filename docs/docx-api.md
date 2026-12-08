# DOCX API

`@udf-js/docx` writes the normalized `UdfDocument` model to a Word `.docx`
file. It runs in the browser and in Node through the `docx` package; no server
or conversion service is involved.

## Usage

```ts
import { writeDocx } from "@udf-js/docx";
import type { UdfDocument } from "@udf-js/core";

const bytes = await writeDocx(document, {
  title: "Bilirkişi Raporu",
  creator: "UDF-JS"
});
```

The returned `Uint8Array` is the complete `.docx` file. The editor loads the
package lazily and downloads the result with the Word MIME type.

## Mapping

- Page size, orientation and margins come from `document.page`; A4 portrait and
  landscape are supported.
- Paragraph alignment, left/right/first-line/hanging indents, line spacing,
  space before/after and rich text marks (bold, italic, underline,
  strikethrough, sub/superscript, colour, font, size and shading) are written as
  direct Word formatting.
- Lists are written as marker text (`•`, `1.`, roman/alpha) with the paragraph
  indents, not as Word numbering definitions.
- Tables support column widths, row heights, cell fills, per-edge borders,
  vertical alignment, `colSpan`, `rowSpan` and nested tables.
- PNG, JPEG, GIF and BMP images are embedded. Missing dimensions are derived
  from the intrinsic size.
- Header and footer blocks repeat on every page. `pageNumber-spec` bits select
  left/centre/right alignment and, with bit 2048, a `PAGE / NUMPAGES` field.
- Explicit `pageBreak` blocks become Word page breaks.
- Word paginates the document itself, so page counts may differ slightly from
  the editor/PDF plan.

## Limitations

- No true Word list numbering; markers are literal text.
- No page background/letterhead (`properties/bgImage`) support.
- WebP images are replaced with a text placeholder.
- Mixed page orientation and per-section page settings are not represented by
  the model.
- The DOCX writer does not embed fonts; Word uses the font names in the model.

Verify formal documents in Word or LibreOffice before filing.
