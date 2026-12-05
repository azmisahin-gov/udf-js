import { readUdf, extractUdfPlainText } from "@udf-js/reader";
import { validateDocumentModel } from "@udf-js/validator";
import { writeUdf } from "@udf-js/writer";
import { buildSampleDocument } from "./sample.mjs";

const document = buildSampleDocument();

const validation = validateDocumentModel(document);
if (!validation.valid) {
  console.error("Model doğrulanamadı:");
  for (const issue of validation.issues) console.error("-", issue.code, issue.message);
  process.exit(1);
}

const bytes = await writeUdf(document);
const reopened = readUdf(bytes);
const plainText = extractUdfPlainText(reopened).text;

const checks = [
  ["format kimliği", reopened.formatId === "1.8"],
  ["gövde metni", plainText.includes("ÖRNEK KURUM BAŞKANLIĞI")],
  ["tablo hücresi", plainText.includes("1.000,00 TL")],
  ["üstbilgi", plainText.includes("T.C. ÖRNEK KURUM")],
  ["altbilgi", plainText.includes("Sentetik örnek belge")]
];

let failed = 0;
for (const [label, ok] of checks) {
  console.log(ok ? "✓" : "✗", label);
  if (!ok) failed += 1;
}

if (failed > 0) {
  console.error(`\n${failed} kontrol başarısız.`);
  process.exit(1);
}
console.log("\nYaz → oku turu başarılı:", bytes.byteLength, "bayt");
