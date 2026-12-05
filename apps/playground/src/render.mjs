import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { convertUdfToDocument, readUdf } from "@udf-js/reader";
import { renderToHtml } from "@udf-js/renderer";

const source = new URL("../out/ornek.udf", import.meta.url);
let bytes;
try {
  bytes = new Uint8Array(await readFile(source));
} catch {
  console.error("Önce örneği oluşturun: pnpm --filter @udf-js/playground create");
  process.exit(1);
}

const document = readUdf(bytes);
const conversion = convertUdfToDocument(document, { allowLossy: true });
if (!conversion.document) {
  console.error("Belge modeline dönüştürülemedi:");
  for (const issue of conversion.issues) console.error("-", issue.code, issue.message);
  process.exit(1);
}

const body = renderToHtml(conversion.document);
const html = `<!doctype html>
<html lang="tr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>UDF-JS render örneği</title>
<style>
  body { margin: 0; padding: 32px; background: #eef1f6; font-family: Georgia, serif; }
  .udf-document { margin: 0 auto; background: #fff; box-shadow: 0 6px 22px rgba(15,31,56,.16); }
</style>
</head>
<body>
${body}
</body>
</html>
`;

const target = new URL("../out/ornek.html", import.meta.url);
await writeFile(target, html);
console.log("HTML oluşturuldu:", fileURLToPath(target));
console.log("Dönüşüm uyarıları:", conversion.issues.length);
