# Editör entegrasyon sözleşmesi

Bu belge, UDF-JS editörünü **Akis**, **CDR Analiz** ve benzeri uygulamalardan
açmak, düzenletmek ve sonucu geri almak için kararlı yüzeyi tanımlar. Sözleşme
geriye dönük uyumludur: eski `?import`, `#udf`, `?importFile` ve `#udffile`
bağlantıları değişmeden çalışmaya devam eder.

## 1. Açma yolları

| Yol | Kullanım | Kaynak sınırı | Not |
| --- | --- | --- | --- |
| `?import=<anahtar>` | Model, aynı kaynakta `localStorage` | Aynı origin | Büyük belgeler için önerilir. |
| `?importFile=<anahtar>` | UDF baytları, aynı kaynakta `localStorage` | Aynı origin | Editör normal okuyucuyu çalıştırır. |
| `#udf=<base64url>` | Model, URL fragment | Kaynaklar arası | Küçük belgeler; URL uzunluk sınırı vardır. |
| `#udffile=<base64url>` | UDF baytları, URL fragment | Kaynaklar arası | Küçük belgeler. |
| `?model=`, `?file=`, `?handoff=` | Eski anahtarların eş anlamlıları | Aynı origin | Uyumluluk için. |
| `postMessage` | Model veya UDF baytları | Her origin | `parentOrigin` ile sınırlandırılabilir. |
| `window.UdfJsEditor` | Aynı origin iframe | Aynı origin | Doğrudan API. |

Ek sorgu parametreleri:

- `returnUrl`: Ana uygulamanın sonucu beklediği adres; editör bunu yalnızca
  `udf-js:ready` ve `udf-js:document-saved` mesajlarında bilgi olarak taşır,
  otomatik yönlendirme yapmaz.
- `parentOrigin`: Gelen `postMessage` mesajlarının kabul edileceği origin.
  Verilmezse editör kaynak ayrımı yapmaz; ana uygulama yine de `event.origin`
  ve `event.source` doğrulamalıdır.
- `embed=1`: Üst çubukta yalnızca dosya adı, PDF, Word, Gönder ve Kaydet
  düğmelerini bırakır. Örnek/Şablon/Aç/Yeni/PWA düğmeleri gizlenir.
- `sendOnSave=1`: Ana uygulama için niyet bilgisidir; editör kayıt sonrası
  `udf-js:document-saved` mesajını zaten gönderir.
- `source`: `akis`, `cdr-analiz` gibi bir etiket; mesajlarda geri döner.

## 2. Kabul edilen veri zarfları

Editör aşağıdaki şekilleri kabul eder ve doğrular:

```jsonc
// 1) Editörün otomatik taslak zarfı (önerilen)
{ "version": 1, "fileName": "rapor.udf", "savedAt": 1700000000000, "model": { /* UdfDocument */ } }

// 2) Doğrudan model
{ "formatId": "1.8", "page": {}, "blocks": [ /* ... */ ] }

// 3) Sarmalanmış model
{ "fileName": "rapor.udf", "model": { /* ... */ } }
{ "fileName": "rapor.udf", "document": { /* ... */ } }

// 4) UDF baytları (base64, sayı dizisi veya ArrayBuffer)
{ "fileName": "rapor.udf", "data": "UEsDBA..." }
{ "fileName": "rapor.udf", "udf": [80, 75, 3, 4] }
```

Eksik `header`, `footer`, `styles`, `assets`, `page.margins` gibi isteğe bağlı
alanlar güvenli varsayılanlarla tamamlanır. Geçersiz bloklar sessizce atılmaz;
model doğrulamadan geçmezse aktarım reddedilir ve boş belge açılmaz. Tek görsel
üst sınırı 96 MiB'dir.

## 3. Aynı kaynakta localStorage (Akis)

```ts
import { buildHandoffUrl } from "@udf-js/editor-adapter";

const url = buildHandoffUrl("https://akis.example/udf-editor/", {
  model,                       // UdfDocument
  fileName: "rapor.udf",
  storage: window.localStorage,
  returnUrl: "https://akis.example/rapor/123",
  parentOrigin: "https://akis.example",
  embed: true,
  sendOnSave: true,
  source: "akis"
});

// Gönderim yapılacaksa opener korunmalıdır; "noopener" kullanılmamalıdır.
window.open(url, "_blank");
```

`buildHandoffUrl` büyük modeli `localStorage`'a yazar ve URL'ye yalnızca anahtarı
koyar. Anahtar, editör belgeyi başarıyla açtıktan sonra silinir. Açma başarısız
olursa anahtar korunur; böylece bozuk bir aktarım sessizce kaybolmaz.

## 4. Kaynaklar arası hash (CDR Analiz)

```ts
import { buildHandoffUrl } from "@udf-js/editor-adapter";

const url = buildHandoffUrl("https://udf.example/editor/", {
  model,
  fileName: "cdr-raporu.udf",
  parentOrigin: "https://cdr-analiz.example",
  source: "cdr-analiz"
});

window.open(url, "_blank");
```

`storage` verilmezse model `#udf=<base64url>` olarak URL fragmentına yazılır.
Fragment sunucuya gönderilmez; ancak tarayıcı geçmişinde görülebilir. Gizli
belgeler için aynı origin `localStorage` yolu veya `postMessage` tercih edilmelidir.

## 5. postMessage protokolü

Her mesaj şu zarfı taşır:

```ts
interface EditorMessage<T> {
  protocol: "udf-js";
  version: 1;
  type: string;
  payload?: T;
}
```

### Ana uygulama → editör

| `type` | `payload` | Açıklama |
| --- | --- | --- |
| `udf-js:open` | Model veya UDF zarfı | Belgeyi açar. |
| `udf-js:request-document` | — | Güncel UDF baytlarını ister. |
| `udf-js:save` | — | Kaydetme akışını çalıştırır. |
| `udf-js:export` | `{ format: "pdf" \| "docx" }` | Dışa aktarma ister. |

### Editör → ana uygulama

| `type` | `payload` | Açıklama |
| --- | --- | --- |
| `udf-js:ready` | `{ version, capabilities }` | Editör hazır. |
| `udf-js:document-loaded` | `{ fileName, model, source, issues? }` | Belge açıldı. |
| `udf-js:document-changed` | `{ fileName }` | Belge değişti (250 ms debounce). |
| `udf-js:document-saved` | `{ fileName, model, udf }` | UDF baytları hazır. `udf` bir `ArrayBuffer`'dır. |
| `udf-js:document-exported` | `{ format, fileName, model, data }` | PDF/DOCX baytları hazır. |
| `udf-js:error` | `{ message }` | Aktarım veya işlem hatası. |

`ArrayBuffer` alanları `postMessage` transfer listesiyle gönderilir. Ana uygulama
`event.origin` ve `event.source` değerlerini doğrulamalıdır. `returnUrl` ve
`source` verilmişse her mesajın `payload` nesnesine eklenir; ana uygulama gelen
belgeyi bu bilgilerle eşleştirebilir.

```ts
window.addEventListener("message", (event) => {
  if (event.origin !== "https://udf.example") return;
  if (event.data?.protocol !== "udf-js") return;

  if (event.data.type === "udf-js:ready") {
    iframe.contentWindow?.postMessage({
      protocol: "udf-js",
      version: 1,
      type: "udf-js:open",
      payload: { model, fileName: "rapor.udf" }
    }, "https://udf.example");
  }

  if (event.data.type === "udf-js:document-saved") {
    const bytes = new Uint8Array(event.data.payload.udf);
    // UDF baytlarını kaydet.
  }
});
```

## 6. Aynı origin iframe API'si

```ts
const editor = iframe.contentWindow?.UdfJsEditor;
if (editor) {
  editor.openModel(model, "rapor.udf");
  const bytes = await editor.save(); // UDF indirir ve ana uygulamaya gönderir
  const current = editor.getModel();
}
```

Mevcut yöntemler: `openModel`, `openUdf`, `getModel`, `getFileName`, `save`,
`sendToHost`, `exportPdf`, `exportWord`, `version`.

## 7. Güvenlik ve gizlilik

- Editör dosyaları yüklemez; tüm işlem tarayıcıda yereldir.
- `parentOrigin` verildiğinde editör yalnızca bu origin'den gelen mesajları kabul eder.
- Ana uygulama her durumda `event.origin` ve `event.source` doğrulamalıdır.
- URL fragmentı tarayıcı geçmişine yazılabilir; hassas belgeler için kullanılmamalıdır.
- Model ve UDF baytları doğrulanır; geçersiz veya aşırı büyük görseller reddedilir.
- UDF açma sınırları: 200 MB sıkıştırılmış, 500 MB açılmış ZIP; 96 MB tek görsel.

## 8. Hata ve temizlik davranışı

- `?import` / `?importFile` anahtarı yalnızca belge başarıyla açıldıktan sonra silinir.
- Bozuk aktarımda anahtar korunur, editör açıklayıcı hata gösterir.
- Başarılı aktarımdan sonra URL'deki handoff parametreleri temizlenir; `embed`,
  `returnUrl`, `parentOrigin` gibi diğer parametreler korunur.
- Kaydetme öncesi model doğrulanır; hata varsa dosya yazılmaz ve kullanıcıya
  gösterilir.
- Düzenlenmemiş dosya kaydedilirse özgün UDF baytları birebir korunur.

## 9. Sürüm uyumluluğu

- Protokol: `udf-js`, sürüm `1`.
- Eski `?import`, `#udf`, `?importFile`, `#udffile` davranışı korunur.
- `EditorDraft` zarfı (`version: 1`) değişmez.
- Yeni alanlar isteğe bağlıdır; bilinmeyen alanlar yok sayılır.
- Editör sürümü `udf-js:ready` mesajındaki `version` alanında bildirilir.

## 10. Entegrasyon test kontrol listesi

- [ ] Aynı origin `?import` ile model açılıyor; anahtar açıldıktan sonra siliniyor.
- [ ] `?importFile` ile üretilmiş UDF açılıyor; okuyucu uyarıları görünüyor.
- [ ] Kaynaklar arası `#udf` ve `#udffile` küçük belgelerde çalışıyor.
- [ ] `udf-js:ready` ve `udf-js:document-loaded` sırası doğru.
- [ ] `udf-js:request-document` UDF baytlarını döndürüyor.
- [ ] `udf-js:document-saved` sonrası ana uygulama dosyayı kaydediyor.
- [ ] `embed=1` üst çubuğu sadeleştiriyor.
- [ ] `parentOrigin` yanlış origin'den gelen mesajı reddediyor.
- [ ] Bozuk payload boş belge açmıyor ve kullanıcıya hata gösteriyor.
- [ ] PDF ve Word dışa aktarma ana uygulamaya `document-exported` gönderiyor.
