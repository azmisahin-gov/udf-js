# Başlangıç kılavuzu

Bu kılavuz, UDF-JS paketlerini kendi projenizde kullanmayı ve tarayıcı
düzenleyicisini çalıştırmayı anlatır. Formatın kendisi için
[UDF nasıl çalışır?](./format-spec/udf-nasil-calisir.md) belgesine bakın.

## Gereksinimler

- Node.js 22 veya üzeri
- pnpm 10 veya üzeri

```bash
corepack enable
pnpm install
pnpm build
pnpm test
pnpm typecheck
```

## Tarayıcı düzenleyicisi

```bash
pnpm dev
```

Tarayıcı açıldığında doğrudan boş bir A4 belge editörü gelir. Üst çubukta beş işlem vardır:
**Aç**, **Kaydet**, **Yeni**, **Şablon** ve **Örnek**.

- **Aç** — bir `.udf` dosyası seçin; dosyayı sayfaya sürükleyebilirsiniz de.
- **Kaydet** — düzenlenen belgeyi `.udf` olarak indirir.
- **Yeni** — boş bir A4 belge açar.
- **Şablon** — T.C., kurum adı, sayı, konu, muhatap, ilgi, gövde, imza, ekler ve dağıtım
  alanlarıyla resmî yazı düzeni açar.
- **Örnek** — logo, grafik, tablo ve hücre içi görsel içeren sentetik bir belge açar.

Editörde:

- Metni doğrudan sayfada yazın; **Enter** yeni paragraf açar.
- Kalın/italik/altı çizili, yazı tipi, punto, renk ve hizalama.
- **Tablo ekle**; seçili hücrede satır/sütun ekleyip çıkarın.
- **Görsel ekle** — gövdeye veya seçili tablo hücresine görsel koyar. Görsel hücreye
  sığmayacak kadar büyükse otomatik küçültülür; geniş tablolar sayfaya sığdırılır.
- **Sayfa sonu** ile yeni sayfa başlatın.

Dosyalar tarayıcıda işlenir; sunucuya yüklenmez. Editör modeli normalize edilmiş bir
kopyadır; bilinmeyen kaynak yapıları korunamayabilir. Üretilen dosyayı resmî kullanımdan
önce UYAP Editör’de açıp doğrulayın.

## Paketler

| Paket | Görev |
| --- | --- |
| `@udf-js/core` | Belge modeli, paragraf ve sayfa yardımcıları. |
| `@udf-js/container` | Güvenli ZIP ön kontrolü ve arşiv yazımı. |
| `@udf-js/xml` | Kaynak koruyan, sınırlı XML ayrıştırıcı. |
| `@udf-js/reader` | UDF okuma, düz metin, önizleme, kaynak korumalı düzenleme. |
| `@udf-js/writer` | Normalize modelden yeni UDF 1.8 üretimi. |
| `@udf-js/validator` | Belge modeli doğrulama. |
| `@udf-js/renderer` | Modeli HTML’e dönüştürme. |

## Belge okuma

```ts
import { extractUdfPlainText, readUdf, extractUdfPagePreview } from "@udf-js/reader";

const bytes = new Uint8Array(await file.arrayBuffer());
const document = readUdf(bytes);

console.log(document.formatId);
console.log(document.entryInfo);

const plainText = extractUdfPlainText(document);
console.log(plainText.text);

const preview = extractUdfPagePreview(document);
console.log(preview.pages.length);
```

## Yeni belge yazma

```ts
import { addParagraph, createDocument } from "@udf-js/core";
import { writeUdf } from "@udf-js/writer";

const document = createDocument();
addParagraph(document, "T.C.", { alignment: "center", marks: { bold: true } });
addParagraph(document, "Örnek metin");

const bytes = await writeUdf(document);
```

## Kaynağı koruyarak metin düzenleme

`writeUdfTextPoolEdits`, mevcut bir UDF dosyasının XML yapısını yeniden
kurmadan metin havuzundaki aralıkları günceller.

```ts
import { readUdf, writeUdfTextPoolEdits } from "@udf-js/reader";

const document = readUdf(bytes);
const edited = writeUdfTextPoolEdits(document, [
  { startOffset: 0, deleteLength: 4, text: "Yeni" }
]);
```

Bir düzenleme güvenli biçimde temsil edilemiyorsa işlem hata verir; bu
bilinçli bir korumadır. Düzenlenmiş çıktıyı resmî işlemlerden önce UYAP
Editör’de doğrulayın.

## Normalize modele dönüştürme

```ts
import { convertUdfToDocument } from "@udf-js/reader";

const conversion = convertUdfToDocument(document);
if (!conversion.document) {
  console.table(conversion.issues);
}

const approved = convertUdfToDocument(document, { allowLossy: true });
```

`allowLossy: true` bilinçli bir onaydır; dönüşüm kayıpsız değildir. Kaynak
`UdfReadResult` her zaman özgün baytları elinde tutar.

## Çalıştırılabilir örnekler

`apps/playground` altında gerçek çalışan örnekler vardır:

```bash
pnpm --filter @udf-js/playground demo
```

## Sınırlar

- Writer yalnızca A4 üretir ve bilinmeyen XML uzantılarını varsayılan olarak reddeder.
- Sayfa numarası alanları hesaplanmaz; ham değerler korunur.
- Önizleme yaklaşıktır; resmî UYAP Editör çıktısının yerini tutmaz.
- Üretilen dosyaları hukuki/resmî kullanımdan önce mutlaka UYAP Editör’de açıp doğrulayın.
