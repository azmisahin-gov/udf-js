import { addParagraph, createDocument, type UdfDocument } from "@udf-js/core";
import { writeUdf } from "@udf-js/writer";

// Small synthetic emblem and bar chart, generated locally. No third-party assets.
const SAMPLE_LOGO_PNG =
  "iVBORw0KGgoAAAANSUhEUgAAAIAAAACACAYAAADDPmHLAAACjElEQVR42u3aTU7rMBQG0OyE3bwhI9bB+LEbxiyGjbCIIgb8VRTs1Haufc8neZZK1f1O6sjNtomIiIiIiAzJ/6eXk/W5FG2tA0NxSTEoKSkEpSSGoIjECBSQGEGrL39z+5B6TYlA0TFhhCxfmWMhhClfecdBUD4Ep8MAKCoGAuVDcBoKQDHxECgfglN3AIqIjQAAANYpf6YsgSACgBWyJADlz4NgSgArBoDE5fdGAAAAbQEc+QAIQIAHwaMAZMj0ANz9CbYBAPrkbbYAJAXwPlsAEgL4OlsAkgE4ny0AiQD8NFsAkgC4NFsAEgD4bbYALA7gr9kCsDCAktkCsCiA0tkCsCCAmtkC4L8AAAAAAAAAAAAAAAAAAKAawL/7x3ALAAAAsAUAAAAAAAAAAAAAAAAAAAAAAAAADoIAAAAAWwAAAAAAAAAAAAAAAAAAAAAAAAAwx0EQAAAAYAsAAAAAAAAAAAAAAAAAAAAAAAAAvBLmlTAAALAFAAAAAAAAAAAAAHzk+e7bqppHxWcBmARASZl7PgPAZAAuFVp7PQATAzgvteZaB0FBX/mqBfBebOl1ACwIoHQBsOAWAECGc4DO5QMAAAArIwh1EtgTAQDt734AFnkA/A1DcwC2gZjlX0LQvHwA4pb/EwIAkpV/jmApAFMjGFj+VwTDAUAQB0CXB8AIAKZDcED5JQi2axIBAQz7fvqvLj8agJXWiNO/IQAgOA5ASTdbi0AQD8Cw8ksBQNAWwbXlNwUAQRwAh5RfAwCCfgBqOth6BIIxCEKWvwcBCPUIrim+e/l7EYBQD2DPjLeR2fMFwbj8015yph+m/NYIrJf5yodA+RAoHwTFg6B4GJQOhqJFRERERGSKvAIDAEm5NlP0FAAAAABJRU5ErkJggg==";

const SAMPLE_CHART_PNG =
  "iVBORw0KGgoAAAANSUhEUgAAAWgAAAC0CAYAAAC5brY1AAAEfElEQVR42u3WsQnCQBiGYUdwCcEZxNoNnMAlLBzB0gWvuUIxKyhYBosg3CWfPC98A+QCD//qJUlaZCtPIEmAliQBWpIALUkCtCQBWpIEaEkSoCUJ0JIkQEsSoCVJgJYkAVqSAC1JArQkAVqSBGhJArQkCdCSJEBLEqAlSYCWJEBLkgD9tf3h+JkkARrQkgRoQEsSoCUJ0ICWJEBLEqABLUmABrQkAVqSAA1oSQK0JAEa0JIEaEBLAjSgJQnQgJYkQEsSoNsCXepgM259O0fPP7Q55oJWl9KBllzQgAY0oCVAC9CAFqABLUBLgAY0oAEtAVqAlgANaEADWgK0AA1oARrQgAa0BGhAAxrQAjSgBWgJ0IAGNKAlQAvQgBagAQ1oQEuAFqABLUADWoCWAA1oQANaArQALQEa0IAGtARoARrQUV12z+gBGtCABjSgAQ1oAVqABjSgAQ1oARrQAjSgAQ1oQAMa0AI0oAVoQAMa0IAWoAVoQE8FutTBZlw60P7hspYO9NTvdEHLBe2CdkG7oAENaEAL0IAGNKABDWhAA1qAFqABDWhAA1qABrQADWhAAxrQgAa0AA1oARrQgAY0oAVoARrQgAY0oAENaEAL0AI0oNOA3pwe0QM0oAENaEADGtACNKABDWhAAxrQgAY0oAVoQAMa0IAWoAENaEADGtCABjSgAS1AAxrQgAY0oAENaEADWoAGNKABDWhAAxrQgAa0AA1oQAMa0AI0oAENaEADGtCABjSgBWhAAxrQgAY0oAENaEA36X7dRg/QgP4J6FKHJksHutW7jJcOdK93Sge61zulAz31O13QLmgXtAvaBe2CBjSgAQ1oQAMa0IAGNKABDWhAAxrQgAY0oAENaEADGtCABjSgAQ1oQAMa0IAGNKABDWhAAxrQgAY0oAENaEADGtCABjSgAQ1oQAMa0IAGNKABDWhAAxrQgAY0oAENaEADGtCABjSgAQ1oQAMa0IAGNKABDWhAAxrQgAY0oAENaEADGtCABjSgAQ1oQAMa0IAGNKABDWhAAxrQgAY0oAENaEADGtCABjSgAQ1oQAMa0IAGNKABDWhAAxrQgAY0oAENaEADGtCABnQm0KUOTZYOdKt3GS8d6F7vlA50r3dKB3rqd7qgXdAuaBe0C9oFDWhAAxrQgAY0oAENaEADGtCABjSgAQ1oQAMa0IAGNKABDWhAAxrQgAY0oAENaEADGtCABjSgAQ1oQAMa0IAGNKABDWhAAxrQgAY0oAENaEADGtCABjSgAQ1oQAMa0IAGNKABDWhAAxrQgAY0oAENaEADGtCABjSgAQ1oQAMa0IAGNKABDWhAAxrQgAY0oAENaEADGtCABjSgAQ1oQAMa0IAGNKABDWhAAxrQgAY0oAENaEADGtCABvRygDYzSxugzcwALUnqGaAlCdCSJEBLEqAlSYCWJEBLkgAtSQK0JAFakgRoSQK0JAnQkiRASxKgJUmAliRAS5IALUmAliQBWpIEaEkCtCQJ0JIEaEkSoCVJgJYkQEuSAC1Jf9YbULnjQdvYsjoAAAAASUVORK5CYII=";

function decodeBase64(value: string): Uint8Array {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

/**
 * Builds a fully synthetic sample UDF used by the editor's "load example"
 * action. It contains no real person or institution data; every name and
 * number is fictional and exists only to demonstrate the format.
 */
export function buildSampleDocument(): UdfDocument {
  const document = createDocument();

  document.assets.push(
    { id: "logo", mediaType: "image/png", data: decodeBase64(SAMPLE_LOGO_PNG), fileName: "logo.png" },
    { id: "chart", mediaType: "image/png", data: decodeBase64(SAMPLE_CHART_PNG), fileName: "grafik.png" }
  );

  const body = (text: string, options: Parameters<typeof addParagraph>[2] = {}) =>
    addParagraph(document, text, options);

  body("Sayı : E-0000/00000", { marks: { fontSize: 11, fontFamily: "Times New Roman" } });
  body("Konu : UDF Belge Formatı Örneği", { marks: { fontSize: 11, bold: true, fontFamily: "Times New Roman" } });
  body("");
  body("Sayın İlgili,", { marks: { fontSize: 11, fontFamily: "Times New Roman" } });
  body(
    "Bu belge, UDF-JS belge stüdyosunu denemek için üretilmiş sentetik bir örnektir. Gerçek kişi veya kurum bilgisi içermez. Metin düzenleme, tablo yapıları, görsel ve grafik yerleştirme ile sayfa sonu davranışı bu dosya üzerinden incelenebilir.",
    { alignment: "justify", marks: { fontSize: 11, fontFamily: "Times New Roman" } }
  );
  body("");
  body("1. Belge Yapısı", { marks: { fontSize: 11, bold: true, fontFamily: "Times New Roman" } });
  body(
    "UDF dosyası bir ZIP arşividir. Belge metni tek bir havuzda tutulur; paragraflar ve tablo hücreleri bu havuza offset ile başvurur. Aşağıdaki tablo, örnek verileri gösterir.",
    { alignment: "justify", marks: { fontSize: 11, fontFamily: "Times New Roman" } }
  );

  document.blocks.push({
    type: "table",
    name: "Örnek Tablo",
    columnWidths: [50, 230, 100, 90],
    border: { width: 0.5, style: "solid", color: "#4a5568", edges: ["top", "right", "bottom", "left"] },
    rows: [
      {
        cells: [
          { verticalAlign: "middle", backgroundColor: "#dbe7f5", blocks: [{ type: "paragraph", alignment: "center", runs: [{ type: "text", text: "No", marks: { bold: true, fontSize: 10 } }] }] },
          { verticalAlign: "middle", backgroundColor: "#dbe7f5", blocks: [{ type: "paragraph", runs: [{ type: "text", text: "Açıklama", marks: { bold: true, fontSize: 10 } }] }] },
          { verticalAlign: "middle", backgroundColor: "#dbe7f5", blocks: [{ type: "paragraph", alignment: "center", runs: [{ type: "text", text: "Adet", marks: { bold: true, fontSize: 10 } }] }] },
          { verticalAlign: "middle", backgroundColor: "#dbe7f5", blocks: [{ type: "paragraph", alignment: "right", runs: [{ type: "text", text: "Tutar", marks: { bold: true, fontSize: 10 } }] }] }
        ]
      },
      {
        cells: [
          { verticalAlign: "middle", blocks: [{ type: "paragraph", alignment: "center", runs: [{ type: "text", text: "1", marks: { fontSize: 10 } }] }] },
          { verticalAlign: "middle", blocks: [{ type: "paragraph", runs: [{ type: "text", text: "Örnek kalem bir", marks: { fontSize: 10 } }] }] },
          { verticalAlign: "middle", blocks: [{ type: "paragraph", alignment: "center", runs: [{ type: "text", text: "2", marks: { fontSize: 10 } }] }] },
          { verticalAlign: "middle", blocks: [{ type: "paragraph", alignment: "right", runs: [{ type: "text", text: "1.000,00 TL", marks: { fontSize: 10 } }] }] }
        ]
      },
      {
        cells: [
          { verticalAlign: "middle", blocks: [{ type: "paragraph", alignment: "center", runs: [{ type: "text", text: "2", marks: { fontSize: 10 } }] }] },
          { verticalAlign: "middle", blocks: [{ type: "paragraph", runs: [{ type: "text", text: "Örnek kalem iki", marks: { fontSize: 10 } }] }] },
          { verticalAlign: "middle", blocks: [{ type: "paragraph", alignment: "center", runs: [{ type: "text", text: "1", marks: { fontSize: 10 } }] }] },
          { verticalAlign: "middle", blocks: [{ type: "paragraph", alignment: "right", runs: [{ type: "text", text: "2.500,00 TL", marks: { fontSize: 10 } }] }] }
        ]
      }
    ]
  });

  body("");
  body("2. Görsel ve Grafik", { marks: { fontSize: 11, bold: true, fontFamily: "Times New Roman" } });
  body(
    "Belgeye gömülü görseller PNG, JPEG veya GIF olarak saklanır. Aşağıdaki grafik, düzenleyicinin görsel yerleştirme ve önizleme yeteneğini göstermek için eklenmiştir.",
    { alignment: "justify", marks: { fontSize: 11, fontFamily: "Times New Roman" } }
  );
  document.blocks.push({ type: "image", assetId: "chart", alt: "Örnek çubuk grafik", width: 300, height: 150 });
  body("Şekil 1 — Örnek çubuk grafik", { alignment: "center", marks: { fontSize: 9, italic: true, fontFamily: "Times New Roman" } });
  body("");
  body("3. Tablo İçinde Görsel", { marks: { fontSize: 11, bold: true, fontFamily: "Times New Roman" } });
  body(
    "Aşağıdaki tablonun sütun genişlikleri toplamda sayfadan büyüktür; düzenleyici tabloyu sayfaya sığdırır ve hücredeki görseli hücre genişliğine göre küçültür.",
    { alignment: "justify", marks: { fontSize: 11, fontFamily: "Times New Roman" } }
  );

  const cell = (text: string) => ({
    blocks: [{ type: "paragraph" as const, runs: [{ type: "text" as const, text, marks: { fontSize: 9, fontFamily: "Times New Roman" } }] }]
  });
  document.blocks.push({
    type: "table",
    name: "Geniş Tablo",
    columnWidths: [100, 100, 100, 100, 100, 100, 100, 100],
    border: { width: 0.5, style: "solid", color: "#4a5568", edges: ["top", "right", "bottom", "left"] },
    rows: [
      {
        cells: [
          {
            verticalAlign: "middle",
            blocks: [
              { type: "image", assetId: "logo", alt: "Hücre içi görsel", width: 48, height: 48 },
              { type: "paragraph", alignment: "center", runs: [{ type: "text", text: "Hücre içi görsel", marks: { fontSize: 8, fontFamily: "Times New Roman" } }] }
            ]
          },
          cell("Hücre 2"),
          cell("Hücre 3"),
          cell("Hücre 4"),
          cell("Hücre 5"),
          cell("Hücre 6"),
          cell("Hücre 7"),
          cell("Hücre 8")
        ]
      },
      { cells: [cell("1"), cell("2"), cell("3"), cell("4"), cell("5"), cell("6"), cell("7"), cell("8")] },
      { cells: [cell("9"), cell("10"), cell("11"), cell("12"), cell("13"), cell("14"), cell("15"), cell("16")] }
    ]
  });
  body("");
  body("Bilgilerinize arz ederim.", { marks: { fontSize: 11, fontFamily: "Times New Roman" } });
  body("");
  body("Ad SOYAD", { alignment: "right", marks: { fontSize: 11, bold: true, fontFamily: "Times New Roman" } });
  body("Örnek Görevli", { alignment: "right", marks: { fontSize: 10, fontFamily: "Times New Roman" } });
  body("");
  body("EKLER :", { marks: { fontSize: 11, bold: true, fontFamily: "Times New Roman" } });
  body("1. Örnek ek belgesi", { marks: { fontSize: 11, fontFamily: "Times New Roman" } });

  return document;
}

/** Serializes the synthetic sample to a UDF archive (used by the playground). */
export async function buildSampleUdf(): Promise<Uint8Array> {
  return writeUdf(buildSampleDocument());
}

/** Official letter skeleton with the usual Turkish correspondence layout. */
export function buildOfficialTemplate(): UdfDocument {
  const document = createDocument();
  const body = (text: string, options: Parameters<typeof addParagraph>[2] = {}) =>
    addParagraph(document, text, options);
  const base = { fontSize: 12, fontFamily: "Times New Roman" };

  body("T.C.", { alignment: "center", marks: { ...base, bold: true } });
  body("KURUM ADI", { alignment: "center", marks: { ...base, bold: true } });
  body("");
  body("MUHATAP", { alignment: "center", marks: { ...base, bold: true } });
  body("");
  body("Sayı : ", { marks: base });
  body("Konu : ", { marks: { ...base, bold: true } });
  body("İlgi : ", { marks: base });
  body("");
  body("Belge metnini buraya yazın.", {
    alignment: "justify",
    firstLineIndent: 35.43,
    marks: base
  });
  body("");
  body("Bilgilerinize arz ederim.", { marks: base });
  body("");
  body("Yer, Tarih", { alignment: "right", marks: base });
  body("");
  body("Ad SOYAD", { alignment: "right", marks: { ...base, bold: true } });
  body("Görev", { alignment: "right", marks: base });
  body("");
  body("Ek:", { marks: { ...base, bold: true } });
  body("EK-1 – Bilirkişi Raporu", { marks: base });
  body("");
  body("DAĞITIM :", { marks: { ...base, bold: true } });
  body("Gereği :", { marks: base });
  body("Bilgi :", { marks: base });

  return document;
}
