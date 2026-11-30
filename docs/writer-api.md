# UDF Writer API

The Writer creates a new UDF 1.8 ZIP archive from the normalized UdfDocument model in @udf-js/core.

## Create a document

    import { addParagraph, addPageBreak, createDocument } from "@udf-js/core";
    import { writeUdf } from "@udf-js/writer";

    const document = createDocument({
      page: {
        orientation: "portrait",
        margins: { top: 42.5, right: 28.35, bottom: 42.5, left: 42.5 }
      }
    });

    addParagraph(document, "T.C.", { alignment: "center" });
    addParagraph(document, "Başvuru metni", {
      alignment: "justify",
      marks: {
        fontFamily: "Times New Roman",
        fontSize: 12,
        bold: true,
        color: "#17365d"
      }
    });
    addPageBreak(document);
    addParagraph(document, "İkinci sayfa");

    const udfBytes = await writeUdf(document);

In a browser, the returned Uint8Array can be wrapped in an application/octet-stream Blob and downloaded with a .udf filename.

## Current supported mapping

| Normalized model | UDF output |
| --- | --- |
| formatId | Root template format_id (defaults to the model value) |
| A4 page, margins in points, portrait/landscape | properties/pageFormat |
| Paragraph alignment | Alignment (0 left, 1 center, 2 right, 3 justify) |
| Text runs and supported marks | Shared text pool ranges and family, size, bold, italic, underline, foreground |
| Recursive tables and cell spans | table, row, cell |
| Page breaks | page-break |
| PNG, JPEG, GIF assets | Embedded imageData base64 image nodes |

The Writer computes startOffset and length in Unicode code points, not UTF-8 bytes or JavaScript UTF-16 code units. Empty paragraphs receive a U+200B placeholder. Images receive a U+FFFC object-replacement character and a one-character range. Text is stored in a CDATA text pool; CDATA terminators are split safely across adjacent sections. The output is packaged as a Deflate-compressed ZIP archive containing content.xml.

    import { serializeUdfXml } from "@udf-js/writer";

    const result = serializeUdfXml(document);
    console.log(result.textPoolCodePoints);
    console.log(result.contentXml); // XML before ZIP packaging
    const bytes = result.bytes;

## Explicit limitations and refusal behavior

- Only A4 (mediaSizeName="1") is mapped at this time. Other page sizes and non-point page settings are rejected instead of guessed.
- The current core model does not represent UDF headers/footers, page-number fields, tab stops, every paragraph spacing/indent property, or all table border and fill attributes.
- Only PNG, JPEG, and GIF image assets are embedded. The binary signature must agree with mediaType.
- Unknown XML extensions are rejected by default because the Writer cannot safely infer where to relocate them. Set preserveUnknownXml: false only when intentionally creating a new output without those extensions. This option does not preserve them.
- writeUdf writes a new normalized document. It is not a source-preserving edit operation for a UdfReadResult. The Reader-to-normalized-model adapter and lossless reserialization of unknown source structures are not implemented.

## Compatibility status

The Writer is experimental. Automated tests validate its ZIP/XML structure, code-point offsets, text escaping, common page and paragraph attributes, nested tables, image embedding, and refusal cases. The generated files have not yet been certified by opening them in multiple official UYAP Editor versions. Do not treat successful serialization as proof that a legal filing will open or print identically in UYAP. Verify generated documents in the official editor before operational use.
