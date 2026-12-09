# Editör denetim raporu ve eylem planı

**Tarih:** 2026-12-09  
**Kapsam:** `apps/web-editor`, `packages/editor-adapter`, reader/writer/pdf/docx
entegrasyon yüzeyi, Akis ve CDR Analiz aktarım yolları.  
**Yöntem:** Kaynak kodu incelemesi, tarayıcıda uçtan uca deneme, birim testleri,
typecheck ve üretim derlemesi.

## 1. Yönetici özeti

Editör, temel belge düzenleme, zengin metin, tablo, görsel, sayfalama, PDF/Word
dışa aktarma ve şablon galerisiyle kullanılabilir durumdaydı. Denetimde üretim
kullanımını doğrudan etkileyen dört boşluk öne çıktı:

1. Belge değiştirildiğinde `contentEditable` DOM'unda eski paragraf metinleri
   kalabiliyordu (özellikle liste ↔ düz paragraf geçişlerinde).
2. Üst/alt bilgiye **sayfa numarası** eklemek ve açılan belgelerdeki sayfa
   numarasını editörde göstermek mümkün değildi.
3. Dış uygulamalarla yalnızca tek yönlü açma vardı; düzenlenen belgeyi geri
   gönderme, olay bildirimi ve gömülü kullanım sözleşmesi yoktu.
4. Kaydedilmemiş değişikliklerde Yeni/Örnek/Şablon/Aç işlemleri veri kaybına yol
   açabiliyor, kayıt öncesi model doğrulanmıyordu.

Bu maddelerin tamamı giderildi; sayfa ayarları, paragraf girintileri, vurgu
rengi, tablo hücresi biçimlendirme ve hücre birleştirme/bölme eklendi. 172 birim
testi, typecheck ve üretim derlemesi geçiyor.

## 2. Bulgular

| # | Önem | Bulgu | Durum |
| --- | --- | --- | --- |
| 1 | Yüksek | Belge değişiminde eski `contentEditable` metinleri kalıyordu. | Düzeltildi: belge sürümü (epoch) ve blok türüne duyarlı anahtarlar. |
| 2 | Yüksek | Sayfa numarası ekleme/düzenleme yoktu; açılan belgelerde görünmüyordu. | Düzeltildi: üst/alt bilgi paneli, editör ve thumbnail önizlemesi. |
| 3 | Yüksek | Dış uygulamaya geri gönderme ve olay sözleşmesi yoktu. | Düzeltildi: `postMessage`, `window.UdfJsEditor`, `Gönder` düğmesi. |
| 4 | Yüksek | Kaydedilmemiş değişiklikte yeni belge açma veri kaybettirebiliyordu. | Düzeltildi: onay akışı ve `beforeunload` uyarısı. |
| 5 | Orta | Kayıt öncesi model doğrulanmıyordu. | Düzeltildi: `validateDocumentModel`. |
| 6 | Orta | `?import` anahtarı okunmadan önce siliniyordu. | Düzeltildi: yalnızca başarılı açmadan sonra silme. |
| 7 | Orta | Bozuk/eksik model alanları editörü çökertebiliyordu. | Düzeltildi: normalize + doğrulama + görsel boyut sınırı. |
| 8 | Orta | Sayfa kenar boşlukları yalnızca 3 ön ayardı. | Düzeltildi: mm bazında özel değerler ve üst/alt bilgi konumu. |
| 9 | Orta | Paragraf girintileri yalnızca ilk satır için vardı. | Düzeltildi: sol/sağ/ilk satır sayısal girişleri. |
| 10 | Orta | Tablo hücresinde arka plan, dikey hizalama, birleştirme/bölme yoktu. | Düzeltildi. |
| 11 | Düşük | Metin vurgusu (arka plan rengi) yoktu. | Düzeltildi. |
| 12 | Düşük | `embed`/gömülü kullanım modu yoktu. | Düzeltildi: `?embed=1`. |
| 13 | Düşük | Dosya adı indirme için temizlenmiyordu. | Düzeltildi: `sanitizeFileName`. |
| 14 | Düşük | Sayfa göstergesi belge sayfa numarasıyla karışabiliyordu. | Düzeltildi: ekran göstergesi `1 / 2` biçiminde. |
| 15 | Düşük | Dar ekranda panel ve tablo araçları taşabiliyordu. | Düzeltildi: mobil panel ve yatay kaydırma. |

## 3. Eylem planı ve sonuç

### P0 — Veri güvenliği ve kararlılık (tamamlandı)

- Belge değişiminde DOM artıklarını temizle.
- Kaydetmeden önce modeli doğrula.
- Kaydedilmemiş değişikliklerde onay iste.
- Handoff anahtarını yalnızca başarılı açmadan sonra sil.
- Gelen modeli normalize et, geçersiz modeli reddet.
- Görsel boyutunu sınırla.

### P1 — Düzenleme kapsamı (tamamlandı)

- Üst/alt bilgi sayfa numarası paneli ve editör önizlemesi.
- Özel sayfa kenar boşlukları, üst/alt bilgi konumları.
- Sol/sağ/ilk satır girintileri.
- Metin vurgusu ve vurguyu kaldırma.
- Tablo hücresi arka planı, dikey hizalama, sağla birleştirme, bölme.
- Sayfa numarası thumbnail ve PDF/Word çıktısıyla uyumlu.

### P1 — Entegrasyon (tamamlandı)

- `?import`, `?importFile`, `#udf`, `#udffile` geriye dönük uyumlu.
- `?model`, `?file`, `?handoff` eş anlamlıları.
- `postMessage` açma, kaydetme, belge isteme, dışa aktarma.
- `window.UdfJsEditor` API'si.
- `?embed=1`, `?parentOrigin=`, `?returnUrl=`, `?sendOnSave=`, `?source=`.
- Akis ve CDR Analiz için ayrı örnekler: [`docs/integration.md`](integration.md).

### P2 — Bakım ve sürdürülebilirlik (tamamlandı)

- Handoff, base64, model normalizasyonu ve sayfa numarası ayrı modüllere ayrıldı.
- `@udf-js/editor-adapter` yeni testlerle genişletildi.
- Entegrasyon sözleşmesi belgelendi.
- Geçici test dosyaları kaldırıldı; yalnızca kalıcı testler bırakıldı.

## 4. Doğrulama

```bash
pnpm typecheck   # 23 görev başarılı
pnpm test        # 22 dosya, 172 test başarılı
pnpm build       # 12 görev başarılı
```

Tarayıcıda elle doğrulananlar:

- Örnek ve Bilirkişi Raporu şablonu; sayfa numarası üst/alt bilgide görünüyor.
- Örnek → şablon geçişinde eski paragraf metni kalmıyor.
- Sayfa numarası hizalaması ve toplam sayfa seçenekleri anında güncelleniyor.
- Tablo hücresi birleştirme ve bölme çalışıyor.
- `?import` ile model, `#udf` ile fragment, iframe `postMessage` ile açma ve
  `udf-js:document-saved` ile 591 baytlık UDF geri gönderimi çalışıyor.
- `Gönder` düğmesi yalnızca ana uygulama bağlıyken görünüyor.

## 4.1 Kullanıcı geri bildirimi turu (0.4.1–0.4.2)

Saha kullanıcısından gelen geri bildirimler üzerine ek düzeltmeler yapıldı:

- **Tab tuşu** artık gerçek UDF sekme düğümü ekler; paragraf içinde odak
  taşımaz. `Shift+Tab` erişilebilirlik için odak gezinmesini korur.
- **Enter**, gövdeye ek olarak üst/alt bilgi ve tablo hücresi paragraflarında da
  yeni paragraf açar; yeni paragraf otomatik odaklanır.
- **Paragraf ekle** düğmesi yeni paragrafa imleci taşır; araç çubuğuna hızlı
  girinti artır/azalt düğmeleri eklendi.
- Hizalama düğmeleri tıklanırken imleç korunur; yazarken kelime/karakter sayısı
  180 ms içinde güncellenir, sayfalama odak kaybında yenilenir.
- **Tablo çerçevesi:** Hücreli / Kenarlıksız seçimi, kenarlık rengi ve kalınlığı
  eklendi. Kenarlıksız tablolar UDF'ye `border="borderNone"` olarak yazılır ve
  imza bloklarında kullanılabilir.
- **UYAP imleç sorunu:** Writer, paragraf sonu `\n` karakterini son metin
  aralığına dahil eder. Böylece UYAP Editör'de cümlenin son karakterine ve satır
  sonuna imleç gelebilir. Tablo hücresi paragrafları da aynı kuralı izler.

## 5. Bilinen sınırlar

Aşağıdakiler bu denetimin kapsamı dışında bırakıldı veya bilinçli olarak
ertelendi:

- Paragraflar arası çoklu metin seçimi (her paragraf ayrı `contentEditable`).
- `rowSpan` içeren hücrelerde güvenli birleştirme/bölme (şu anda reddedilir).
- WebP/BMP görsellerinin UDF için PNG'ye otomatik dönüştürülmesi.
- `content.xml` içindeki bilinmeyen XML öğelerinin düzenleme sonrası korunması.
- Karışık sayfa yönü / bölüm bazlı sayfa ayarları.
- PDF'te tablo başlık satırının her sayfada yinelenmesi.
- DOCX çıktısında editör sayfa planının birebir kullanılması.

Bu sınırlar kullanıcıya görünen hata olarak değil, belgelenmiş davranış olarak
ele alınmalıdır. Resmî/legal kullanımdan önce üretilen dosya UYAP Editör'de
doğrulanmalıdır.

## 6. Sürdürülebilirlik notları

- Yeni bir dış uygulama eklenecekse önce `docs/integration.md` sözleşmesine
  uyulmalı; özel bir yol icat edilmemelidir.
- `packages/editor-adapter` saf, DOM'suz yardımcıları barındırır; yeni iş
  kuralları burada test edilmelidir.
- `apps/web-editor` yalnızca görünüm ve tarayıcı API'lerini birleştirir.
- Sayfa numarası, handoff ve model normalizasyonu değişirse ilgili birim
  testleri ve `docs/integration.md` birlikte güncellenmelidir.
