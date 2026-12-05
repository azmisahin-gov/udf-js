import { addPageBreak, addParagraph, createDocument } from "@udf-js/core";

/** A fully synthetic document shared by the playground examples. */
export function buildSampleDocument() {
  const document = createDocument();

  document.header.push({
    type: "paragraph",
    alignment: "center",
    runs: [{ type: "text", text: "T.C. ÖRNEK KURUM", marks: { bold: true, fontSize: 11 } }]
  });
  document.footer.push({
    type: "paragraph",
    alignment: "center",
    runs: [{ type: "text", text: "Sentetik örnek belge", marks: { fontSize: 9, italic: true } }]
  });

  addParagraph(document, "T.C.", { alignment: "center", marks: { bold: true, fontSize: 12 } });
  addParagraph(document, "ÖRNEK KURUM BAŞKANLIĞI", { alignment: "center", marks: { bold: true, fontSize: 12 } });
  addParagraph(document, "Sayı: E-0000/00000", { marks: { fontSize: 11 } });
  addParagraph(document, "Konu: UDF-JS playground örneği", { marks: { fontSize: 11, bold: true } });
  addParagraph(document, "");
  addParagraph(document, "Sayın İlgili,", { marks: { fontSize: 11 } });
  addParagraph(
    document,
    "Bu belge UDF-JS paketlerinin nasıl kullanıldığını göstermek için üretilmiş sentetik bir örnektir. Gerçek kişi veya kurum bilgisi içermez.",
    { alignment: "justify", marks: { fontSize: 11 } }
  );

  document.blocks.push({
    type: "table",
    name: "Örnek Tablo",
    columnWidths: [160, 180, 120],
    border: { width: 0.5, style: "solid", color: "#333333", edges: ["top", "right", "bottom", "left"] },
    rows: [
      {
        cells: [
          { backgroundColor: "#e8eef7", blocks: [{ type: "paragraph", runs: [{ type: "text", text: "Sıra", marks: { bold: true } }] }] },
          { backgroundColor: "#e8eef7", blocks: [{ type: "paragraph", runs: [{ type: "text", text: "Açıklama", marks: { bold: true } }] }] },
          { backgroundColor: "#e8eef7", blocks: [{ type: "paragraph", runs: [{ type: "text", text: "Tutar", marks: { bold: true } }] }] }
        ]
      },
      {
        cells: [
          { blocks: [{ type: "paragraph", runs: [{ type: "text", text: "1" }] }] },
          { blocks: [{ type: "paragraph", runs: [{ type: "text", text: "Örnek kalem" }] }] },
          { blocks: [{ type: "paragraph", runs: [{ type: "text", text: "1.000,00 TL" }] }] }
        ]
      }
    ]
  });

  addParagraph(document, "");
  addParagraph(document, "Bilgilerinize arz ederim.", { marks: { fontSize: 11 } });
  addPageBreak(document);
  addParagraph(document, "İkinci sayfa", { alignment: "center", marks: { bold: true } });

  return document;
}
