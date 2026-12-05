# Playground

UDF-JS paketlerini kendi projenizde nasıl kullanacağınızı gösteren çalıştırılabilir
örnekler. Tüm içerik sentetiktir; gerçek kişi veya kurum bilgisi içermez.

## Çalıştırma

Depo kökünde bağımlılıkları kurun ve paketleri derleyin:

```bash
corepack enable
pnpm install
pnpm build
```

Ardından örnekleri çalıştırın:

```bash
pnpm --filter @udf-js/playground create    # out/ornek.udf üretir
pnpm --filter @udf-js/playground read      # okur, düz metin ve önizleme yazdırır
pnpm --filter @udf-js/playground render    # out/ornek.html üretir
pnpm --filter @udf-js/playground roundtrip # yaz → oku turunu doğrular
```

Hepsini sırayla çalıştırmak için:

```bash
pnpm --filter @udf-js/playground demo
```

## Dosyalar

- `src/sample.mjs` — sentetik `UdfDocument` modeli.
- `src/create.mjs` — modeli UDF 1.8 ZIP arşivine yazar.
- `src/read.mjs` — UDF arşivini okur, düz metin ve sayfa önizlemesi üretir.
- `src/render.mjs` — modeli HTML’e dönüştürür.
- `src/roundtrip.mjs` — yaz/oku turunu ve model doğrulamasını kontrol eder.

## Kendi projenizde kullanım

Paketler yayınlanana kadar depo içinden `workspace:*` bağımlılığı ile kullanılabilir.
Temel akış:

```js
import { addParagraph, createDocument } from "@udf-js/core";
import { writeUdf } from "@udf-js/writer";
import { readUdf, extractUdfPlainText } from "@udf-js/reader";

const document = createDocument();
addParagraph(document, "Merhaba");
const bytes = await writeUdf(document);

const reopened = readUdf(bytes);
console.log(extractUdfPlainText(reopened).text);
```
