# UDF 1.8 — observed structure profile

**Status:** evidence-based working notes, not an official schema.

This document records what was directly observed in ten supplied UDF files on 2026-11-30. It deliberately separates observed structure from assumptions. It is not an XSD, normative UDF specification, or guarantee of compatibility with every UYAP Editor version.

## 1. Container observations

Across all ten supplied files:

- The file is a ZIP archive.
- The observed ZIP entry compression method is Deflate (method 8).
- Every file contains `content.xml`.
- Nine files contained only `content.xml`.
- One file also contained `documentproperties.xml`.
- Every inspected `content.xml` uses a `template` root with `format_id="1.8"`.

These observations are strong evidence for the supplied corpus, but do not prove that every historical or future UDF file has exactly this package layout.

## 2. Common XML shape

The observed top-level structure is:

```xml
<template format_id="1.8">
  <content><![CDATA[...shared text pool...]]></content>
  <properties>
    <pageFormat ... />
  </properties>
  <elements resolver="hvl-default">
    <!-- document blocks -->
  </elements>
  <styles>
    <style ... />
  </styles>
</template>
```

Observed root sections:

- `content`: CDATA text pool.
- `properties/pageFormat`: page attributes.
- `elements`: ordered document elements, with `resolver="hvl-default"` in the supplied corpus.
- `styles/style`: style definitions. Both `default` and `hvl-default` occur in the supplied corpus.

The section order above is observed in the supplied files. The project should preserve unknown nodes and attributes rather than assume this list is exhaustive.

## 3. Text pool and offsets

The `content` CDATA value acts as a shared text pool. Nested `content` and `space` nodes, and some object nodes such as `image`, carry `startOffset` and `length` attributes.

Observed examples include:

- A simple document with one range starting at 0 and length 29.
- A font test with multiple adjacent ranges carrying different character-style attributes.
- A table/image test with ranges inside table-cell paragraphs and an image placeholder range.
- A mixed document with ranges under paragraphs, header/footer content, tables, and an image.
- A long report sample where some characters in the text pool are not covered by the observed ranges.

Implementation consequences:

1. Treat offsets as references into the shared text pool, not as independent paragraph strings.
2. Do not assume the text pool is always fully partitioned by ranges.
3. Do not assume all ranges are direct children of top-level paragraphs; ranges occur inside table cells, header/footer paragraphs, and image nodes.
4. Preserve exact source offsets and raw text until the offset unit has been verified.
5. The supplied corpus contains no supplementary-plane Unicode test (for example, emoji). UTF-16 code units, Unicode code points, and grapheme clusters therefore remain an open compatibility question.

The current evidence is not sufficient to declare the offset unit or inclusive/exclusive end convention as a universal rule.

## 4. Observed element types

The supplied files contain these element names:

- `paragraph`
- `table`
- `row`
- `cell`
- `image`
- `header`
- `footer`
- `page-break`
- `space`
- `content`

Tables use a nested hierarchy:

```xml
<table tableName="..." columnCount="..." columnSpans="..." border="...">
  <row rowName="..." rowType="...">
    <cell>
      <paragraph ...>
        <content startOffset="..." length="..." />
      </paragraph>
    </cell>
  </row>
</table>
```

Nested tables were also observed inside table cells. The reader and document model must support recursive table content rather than only top-level tables.

## 5. Observed formatting attributes

### Character/range attributes

- `family`
- `size`
- `bold`
- `italic`
- `underline`
- `strikethrough`
- `subscript`
- `superscript`
- `foreground`
- `background`
- `resolver`

### Paragraph attributes

- `Alignment`
- `LineSpacing`
- `LeftIndent`
- `RightIndent`
- `FirstLineIndent`
- `Bulleted`
- `BulletType`
- `Numbered`
- `NumberType`
- `ListLevel`
- `ListId`
- `SpaceBefore`
- `SpaceAfter`

Enum meanings and units must be confirmed before mapping these values into a public API. For example, the corpus contains numeric `Alignment` values 0–3 and several `pageNumber-spec` values, but those numbers are not yet authoritatively decoded.

### Table attributes

Observed table attributes include:

- `tableName`
- `columnCount`
- `columnSpans`
- `border`
- `borderColor`
- `borderWidth`

Observed row attributes include `rowName`, `rowType`, and, in some files, `height`.

Cells may contain paragraphs, spaces, or nested tables.

### Image attributes

The supplied image samples contain an `image` node with:

- `imageData`: an embedded Base64 payload that decodes to PNG in the inspected samples;
- `width` and `height`;
- `startOffset` and `length`.

The inspected image sample reports dimensions 510 × 271. This is a sample observation, not a fixed image size rule.

### Header and footer attributes

The supplied files use `header` and `footer` nodes. Page-number related attributes observed include:

- `pageNumber-spec`
- `pageNumber-color`
- `pageNumber-fontFace`
- `pageNumber-fontSize`
- `pageNumber-foreStr`
- `pageNumber-pageStartNumStr`
- `color-boundary`
- `background`
- `foreground`

The meaning of the `BSP32_*` values is not yet decoded. Header/footer paragraphs may also carry normal font and paragraph attributes.

## 6. Page properties

The supplied files contain `properties/pageFormat` with attributes including:

- `mediaSizeName`
- `leftMargin`
- `rightMargin`
- `topMargin`
- `bottomMargin`
- `paperOrientation`
- `headerFOffset`
- `footerFOffset`

Values vary between samples. The numeric codes, physical units, and conversion rules are not yet established. The writer must preserve original values or use verified mappings; it must not silently substitute guessed A4, orientation, or point/mm conversions.

## 7. Additional package metadata and parser safety

One supplied file contains `documentproperties.xml` in addition to `content.xml`. It is Java-properties-style XML and includes a `DOCTYPE` declaration referencing a Java properties DTD. The document contains a metadata key named `uyapsicil`.

The metadata value is intentionally not reproduced here. It must be treated as potentially identifying information and must not be copied into public fixtures.

Reader security requirements:

- Never fetch or resolve external DTDs/entities.
- Disable external entity expansion.
- Apply archive entry count, compressed-size, and total uncompressed-size limits.
- Reject absolute paths and path traversal entries.
- Report unknown metadata and XML nodes without silently dropping them.

## 8. Open questions

- Exact offset unit and boundary convention.
- Meaning of `mediaSizeName`, `paperOrientation`, `Alignment`, and `pageNumber-spec` enum values.
- Complete table border, cell-span, row-height, and nested-table behavior.
- All image payload variants and placement semantics.
- Page-break semantics.
- Header/footer inheritance and page-number formatting.
- Whether metadata, signatures, or other package entries vary by UYAP Editor version.
- Which official correspondence rules or document templates apply to each target document class.

## 9. Evidence boundary

This profile is based on ten supplied files, not on a complete official UDF specification. The SDK should expose unsupported constructs as warnings or preserved extensions until their behavior is reproduced in the official editor.
