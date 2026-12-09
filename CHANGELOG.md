# Değişiklik Günlüğü

Bu dosya kullanıcıya görünen önemli değişiklikleri özetler. Sürüm numarası
`apps/web-editor/package.json` içinde tutulur; `v*` etiketi GitHub Release üretir.

## 0.4.2 — 2026-12-09

### Tablo çerçevesi ve imza blokları

- Tablo araçlarına **Hücreli / Kenarlıksız** seçimi, kenarlık rengi ve kalınlığı
  eklendi. Kenarlıksız tablolar imza blokları için kullanılabilir.
- Kenarlıksız tablolar UDF'ye `border="borderNone"` olarak yazılır; okuyucu bu
  değeri `border.style = "none"` olarak modele aktarır. PDF ve DOCX de çerçevesiz
  tabloyu destekler.
- Yazıcı testlerine `borderNone` kapsamı eklendi.

## 0.4.1 — 2026-12-09

### Kullanıcı geri bildirimi düzeltmeleri

- **Tab tuşu** artık paragrafta gerçek UDF sekme düğümü ekler; odak taşımaz.
  `Shift+Tab` erişilebilirlik için odak gezinmesini korur.
- **Enter** gövde, üst/alt bilgi ve tablo hücresi paragraflarında yeni paragraf
  oluşturur; yeni paragraf otomatik odaklanır.
- **Paragraf ekle** düğmesi yeni paragrafı ekler ve imleci içine taşır.
- Araç çubuğuna hızlı **girinti artır/azalt** düğmeleri eklendi; hizalama
  düğmeleri tıklanırken imleç korunur.
- Yazarken kelime/karakter sayısı 180 ms içinde güncellenir; sayfalama odak
  kaybında yenilenir.
- **UYAP imleç düzeltmesi:** yazıcı, paragraf sonu `\n` karakterini son metin
  aralığına dahil eder. Böylece UYAP Editör'de cümlenin son karakterine ve
  satır sonuna imleç gelebilir. Tablo hücresi paragrafları da aynı kuralı kullanır.
- Yazıcı testlerine paragraf/hücre sonu `\n` kapsamı eklendi.

## 0.4.0 — 2026-12-09

### Tam kapsamlı düzenleme

- **Sayfa no paneli:** üst/alt bilgiye sayfa numarası ekleme; hizalama, toplam
  sayfa, ön/son metin, başlangıç numarası ve punto. Numara editörde,
  thumbnail’larda, PDF ve Word çıktısında görünür.
- **Sayfa paneli:** mm bazında özel kenar boşlukları, yön ve üst/alt bilgi
  konumları.
- **Paragraf paneli:** sol/sağ/ilk satır girintileri sayısal olarak.
- **Metin vurgusu:** vurgu rengi ve vurguyu kaldırma.
- **Tablo hücresi:** arka plan rengi, dikey hizalama, sağdaki hücreyle
  birleştirme ve birleşik hücreyi bölme.
- **Kayıt güvenliği:** kayıt öncesi model doğrulama; kaydedilmemiş
  değişiklikte Yeni/Örnek/Şablon/Aç onayı ve sekme kapanış uyarısı.
- Dosya adı temizleme, 200 MB dosya ön kontrolü ve daha açıklayıcı hatalar.
- Sayfa göstergesi belge sayfa numarasıyla karışmayacak biçimde `1 / 2` olarak
  sadeleştirildi.

### Akis ve CDR Analiz entegrasyonu

- `?import`, `?importFile`, `#udf`, `#udffile` geriye dönük uyumlu.
- `?model`, `?file`, `?handoff` eş anlamlıları; `?embed=1`, `?parentOrigin=`,
  `?returnUrl=`, `?sendOnSave=`, `?source=` seçenekleri.
- `postMessage` protokolü: `udf-js:ready`, `open`, `request-document`, `save`,
  `export`, `document-loaded`, `document-changed`, `document-saved`,
  `document-exported`, `error`.
- Aynı origin iframe için `window.UdfJsEditor` API'si
  (`openModel`, `openUdf`, `getModel`, `save`, `sendToHost`, `exportPdf`,
  `exportWord`).
- Ana uygulama bağlıyken üst çubukta **Gönder** düğmesi; kaydetme sonrası UDF
  baytları ana uygulamaya gönderilir.
- Handoff anahtarı yalnızca belge başarıyla açıldıktan sonra silinir; bozuk
  payload boş belge açmaz, hata gösterir.
- Sözleşme: `docs/integration.md`.

### Kararlılık ve sürdürülebilirlik

- Belge değişiminde `contentEditable` DOM artıkları temizlenir; liste ↔ düz
  paragraf geçişlerinde eski metin kalmaz.
- Gelen modeller normalize edilir; eksik koleksiyonlar varsayılanlarla
  tamamlanır, geçersiz modeller reddedilir. Tek görsel sınırı 96 MiB.
- `@udf-js/editor-adapter` yeni `handoff`, `page-number`, `document` ve
  `base64` modülleriyle genişletildi; 172 birim testi geçiyor.
- Denetim ve eylem planı: `docs/editor-denetim-raporu.md`.

## 0.3.8 — 2026-12-08

### Word (DOCX) çıktısı

- Yeni `@udf-js/docx` paketi: normalize modelden tarayıcıda gerçek `.docx`.
- Paragraf/run biçimleri, girintiler, satır aralığı, tablolar, görseller
  (PNG/JPEG/GIF/BMP), antet/alt bilgi, sayfa numarası ve sayfa sonları.
- Editör üst çubuğuna **Word** düğmesi; paket isteğe bağlı ayrı chunk olarak
  yüklenir.
- Sınırlar: gerçek Word liste numaralandırması yok (işaretler metin), sayfa
  arka planı/antet görseli yok, WebP yer tutucu.

## 0.3.7 — 2026-12-08

### PDF sayfa sınırları editöre bağlandı

- PDF dışa aktarma artık editörün sayfa planını kullanır: paragraf ve tablo
  parçaları PDF’te de aynı sayfalara yerleştirilir.
- Böylece ekrandaki “Sayfa X / Y” ile PDF sayfa sayısı aynı olur.
- Plan verilmezse yazıcı eskisi gibi otomatik sayfalar.
- Sayfa planı, paragraf metin aralıklarını ve tablo satır aralıklarını taşır.

## 0.3.6 — 2026-12-08

### Sayfa thumbnail’ları

- Sağdaki **Sayfalar** paneli her sayfanın küçük, statik önizlemesini gösterir.
- Thumbnail’a tıklayınca o sayfaya gidilir; geçerli sayfa mavi çerçeveyle
  vurgulanır.
- Panel dar ekranlarda gizlenir; durum çubuğundaki **Sayfalar / Sayfaları gizle**
  düğmesiyle açılıp kapatılır.
- Paragraf ve tablo parçaları, antet/alt bilgi ve görseller thumbnail’da
  gösterilir.

## 0.3.5 — 2026-12-08

### Paragraf satır bölme

- Uzun paragraflar artık **satır bazında** sayfalara bölünür; devam parçaları
  düzenlenebilir kalır.
- Bir parça üzerindeki düzenleme, orijinal paragrafın ilgili metin aralığına
  geri yazılır; odak kaybında sayfalama yenilenir.
- Son parça dışındaki parçalarda son satır iki yana yaslanır; ilk satır girintisi
  yalnızca ilk parçada uygulanır.
- Aynı uzun paragraf editörde ve PDF’te 2 sayfaya bölündü (test).

## 0.3.4 — 2026-12-08

### Tablo satırı bölme ve ölçümlü sayfalama

- Uzun tablolar sayfa sınırında **satır bazında** bölünür; editör ve PDF aynı
  satır aralıklarını kullanır. `rowSpan` grupları bölünmez.
- Sayfalama artık gerçek DOM yüksekliklerini ölçer; canvas tahmini yalnızca ilk
  geçişte kullanılır.
- Editör fontları PDF ile aynı Liberation yüzlerine eşlendi (`@font-face`);
  ekran ve PDF metrikleri yakınlaştı.
- Paragraf/tablo/görsel çevresindeki düzenleme dolguları kaldırıldı; sayfa
  düzeni PDF’e yaklaştırıldı.
- Durum çubuğuna sayfa seçme açılır listesi eklendi.
- Sınır: tek bir çok uzun paragraf satır bazında bölünmez.

## 0.3.3 — 2026-12-08

### Editörde otomatik sayfalama

- Blok yükseklikleri canvas ile ölçülerek içerik otomatik sayfalara bölünür;
  durum çubuğu ve sayfa altı “Sayfa X / Y” gerçek sayfa sayısını gösterir.
- Elle konan sayfa sonları korunur.
- Durum çubuğuna önceki/sonraki sayfa düğmeleri ve sayfa göstergesi eklendi.
- Editörde satır aralığı çarpan olarak düzeltildi (`LineSpacing` 0.08 → 1.08).
- Sınır: blok içi (paragraf/tablo satırı) bölme yoktur; tek çok uzun blok
  sayfayı taşırabilir.

## 0.3.2 — 2026-12-08

### Büyük XML kaynakları

- XML ayrıştırıcı sınırı 20 MB'tan 500 MB'a, düğüm sınırı 250 binden 2
  milyona yükseltildi. `XML source exceeds the 20971520 byte limit` hatası
  büyük `content.xml` dosyalarında artık çıkmaz.
- Boyut denetimi, küçük belgelerde tüm kaynağı yeniden kodlamadan yapılır.

## 0.3.1 — 2026-12-08

### Gerçek UDF uyumu ve büyük belgeler

- ZIP sınırı 25 MB'tan 200 MB sıkıştırılmış / 500 MB açılmışa, tek görsel
  sınırı 6 MB'tan 96 MB'a yükseltildi.
- `LineSpacing` artık UDF birimine göre çözülür (`0.08` → 1.08); eski davranış
  gerçek belgelerde satırları üst üste bindiriyordu.
- `Hanging` (asılı girinti) modele aktarılır.
- `properties/bgImage` antet/arka plan görseli modele, editör önizlemesine ve
  PDF çıktısına eklendi.
- Sayfa numarası `pageNumber-spec` bitleri çözülür (orta/sağ hizalama, toplam
  sayfa, ayırıcı); üst/alt bilgi `headerFOffset`/`footerFOffset` ve
  `startPage`/`stopPage` değerlerine göre yerleştirilir.
- GIF/BMP/WebP görseller tarayıcıda PNG'ye çevrilerek PDF'e gömülür.
- Ondalıklı `Alignment` / `paperOrientation`, named/rgba renkler ve sayfa sonu
  içindeki paragraflar desteklenir.
- Yedek font Latin, Yunan, Kiril ve yaygın sembolleri kapsayacak şekilde
  genişletildi.

## 0.3.0 — 2026-12-07

### Tarayıcı içi PDF dışa aktarma

- Yeni `@udf-js/pdf` paketi: normalize modelden gerçek, metin aranabilir PDF;
  sunucu veya tarayıcı yazdırma penceresi kullanılmaz.
- `pdf-lib` ve gömülü Liberation Serif/Sans fontları; Türkçe karakterler ve
  `₺` gibi eksik glifler için DejaVu tabanlı yedek font.
- Otomatik sayfalama, üst/alt bilgi, sayfa numarası, listeler, iç içe ve
  birleşik hücreli tablolar, PNG/JPEG görseller, sayfa yönü ve kenar boşlukları.
- Editör üst çubuğuna **PDF** düğmesi; PDF yazıcı isteğe bağlı ayrı chunk
  olarak yüklenir.
- PDF fontları service worker önbelleğine eklendi; çevrimdışı dışa aktarma.
- `docs/pdf-api.md`, birim testleri ve tarayıcıda uçtan uca doğrulama.

## 0.2.0 — 2026-12-06

### Masaüstü kurulabilir uygulama (PWA)

- `manifest.json`, service worker, 192/512/maskable ikonlar ve Apple meta etiketleri.
- Chrome/Edge'de “Uygulamayı yükle” ile masaüstü simgesi; çevrimdışı açılış.
- Odaklanmada ve 30 dakikada bir güncelleme kontrolü; “Yeni sürüm hazır” bandı.
- Sürüm etiketi üst çubukta; `v*` etiketleri için GitHub Release iş akışı.

### Editör

- 35 şablonluk aranabilir/filtreli galeri (resmî, dilekçe, iş, rapor, kişisel,
  İngilizce).
- Sayfa numaralı **Bilirkişi Raporu** şablonu.
- Gerçek UYAP listeleri, seçime göre zengin metin, üst/alt simge, biçim temizleme.
- Geri al/ileri al, otomatik taslak, bul/değiştir, paragraf paneli, yazdırma.
- Zoom %50–%200, Sayfa/Genişlik sığdırma, kelime/karakter sayısı.
- Üst/alt bilgi ekle/sil, sayfa yönü, kenar boşluğu ön ayarları, görsel sürükleme.

### UYAP uyumluluğu

- UYAP Editör 5.4.20 ile listeler, sayfa numarası, sayfa kesmesi, iç içe tablolar,
  adlandırılmış stiller ve görseller doğrulandı.
- Boş `<page-break/>` yerine iç paragraflı sayfa kesmesi.
- `pageNumber-*` ve stil `description` / `FONT_ATTRIBUTE_KEY` alanları korunuyor.
- `content.xml` dışındaki arşiv girdileri ve düzenlenmemiş dosya baytları korunuyor.

### Doğrulama

- 130 birim testi; typecheck ve build.
- UYAP fixture dönüşümü 0 uyarı.
- 1.326 blok + 120 tablo için yazma ~33 ms, okuma/dönüştürme ~89 ms.
