import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import {
  extractUdfPagePreview,
  extractUdfPlainText,
  inspectUdfSourcePreservation,
  readUdf
} from "@udf-js/reader";

const source = new URL("../out/ornek.udf", import.meta.url);
let bytes;
try {
  bytes = new Uint8Array(await readFile(source));
} catch {
  console.error("Önce örneği oluşturun: pnpm --filter @udf-js/playground create");
  process.exit(1);
}

const document = readUdf(bytes);
console.log("Dosya:", fileURLToPath(source));
console.log("Format kimliği:", document.formatId);
console.log("Arşiv girdileri:", document.entryInfo.map((entry) => entry.path).join(", "));

const plainText = extractUdfPlainText(document);
console.log("\n--- Düz metin ---\n" + plainText.text);

const preview = extractUdfPagePreview(document);
console.log("\n--- Önizleme ---");
console.log("Sayfa sayısı:", preview.pages.length);
console.log("Sayfa boyutu:", preview.pageGeometry.sizeLabel, preview.pageGeometry.orientation);
if (preview.warnings.length) console.log("Uyarılar:", preview.warnings.join(" | "));

const inventory = inspectUdfSourcePreservation(document);
console.log("\n--- Kaynak koruma ---");
console.log("Metin havuzu düzenlenebilir:", inventory.canPatchTextPoolSafely);
console.log("Opak arşiv girdisi:", inventory.opaqueArchiveEntries.length);
