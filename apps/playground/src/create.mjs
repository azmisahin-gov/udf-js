import { mkdir, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { writeUdf } from "@udf-js/writer";
import { buildSampleDocument } from "./sample.mjs";

const bytes = await writeUdf(buildSampleDocument());
await mkdir(new URL("../out/", import.meta.url), { recursive: true });
const target = new URL("../out/ornek.udf", import.meta.url);
await writeFile(target, bytes);

console.log("Örnek UDF oluşturuldu:", fileURLToPath(target));
console.log("Boyut:", bytes.byteLength, "bayt");
console.log("Sonra çalıştırın: pnpm --filter @udf-js/playground read");
