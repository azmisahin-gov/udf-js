# AGENTS.md — UDF-JS

Bu dosya, projeyi devralan geliştirici/ajan için hızlı bağlam ve çalışma
kurallarıdır.

## Proje nedir?

UDF 1.8 belgelerini okuyan, inceleyen, düzenleyen ve yazan TypeScript
monorepo'su; ayrıca tarayıcıda çalışan tek sayfalık bir A4 editörü.

## Komutlar

Gereksinimler: Node.js 22+, pnpm 10+.

```bash
corepack enable
pnpm install
pnpm build        # önce paketler, sonra web-editor
pnpm test         # vitest
pnpm typecheck
pnpm dev          # web-editor (varsayılan Vite portu)
```

Gerekirse:

```bash
pnpm exec vite --host 0.0.0.0 --port 12000   # apps/web-editor içinde
pnpm --filter @udf-js/playground demo        # SDK örnekleri
```

## Yapı

- `packages/core` — `UdfDocument` modeli, `createDocument`, `addParagraph`.
- `packages/xml` — kaynak koruyan, sınırlı XML ayrıştırıcı.
- `packages/container` — güvenli ZIP ön kontrolü ve yazımı.
- `packages/reader` — UDF okuma, düz metin, sayfa önizlemesi, kaynak korumalı
  düzenleme, normalize modele dönüşüm.
- `packages/writer` — normalize modelden UDF 1.8 XML/ZIP üretimi.
- `packages/validator` — model doğrulama.
- `packages/renderer` — modeli HTML'e çevirme.
- `packages/pdf` — modeli tarayıcıda gerçek, metin aranabilir PDF'e çevirme
  (sayfalama, tablo, görsel, üst/alt bilgi, sayfa numarası, gömülü Türkçe fontlar).
- `packages/docx` — modeli tarayıcıda `.docx` dosyasına çevirme (paragraf/run,
  tablo, görsel, antet/alt bilgi, sayfa numarası, sayfa sonu).
- `packages/templates` — 6 kategoride 35 sentetik Türkçe/İngilizce belge
  şablonu (resmî yazışma, dilekçe, iş, iç yazışma/rapor, kişisel/kariyer);
  bunlardan biri sayfa numaralı **Bilirkişi Raporu** şablonudur.
- `apps/web-editor` — tek sayfalık tarayıcı editörü.
- `apps/playground` — çalıştırılabilir SDK örnekleri.
- `docs/format-spec` — gözlemlenen yapılar, örnek envanteri, UYAP uyumluluk notları.

## Değişmez kurallar

- **Gerçek hukuki/kişisel `.udf` dosyalarını commit etmeyin.** `*.udf` gitignore
  içindedir; `samples/` yalnız yerel inceleme içindir.
- Reader özgün baytları korumalıdır; doğrulanmamış offset/enum değerleri
  tahmin edilmemelidir.
- Writer deneyseldir: yalnız A4 üretir, bilinmeyen XML'i varsayılan olarak
  reddeder. Üretilen dosyalar UYAP Editör'de doğrulanmalıdır.
- `@udf-js/core` DOM/Node API'lerinden bağımsız kalmalıdır.
- Editör model tabanlıdır: düzenlemeler `UdfDocument` üzerinde yapılır, kayıt
  `writeUdf` ile üretilir.

## Editörün mevcut durumu

- Üst çubuk: **Örnek**, **Şablon**, **Aç**, **Yeni**, **PDF**, **Word**,
  **Gönder** (ana uygulama bağlıysa), **Kaydet**. Dosya adı yanında
  **Kaydedilmedi / Kaydedildi** durumu gösterilir.
- **Dış uygulama entegrasyonu:** `?import`, `?importFile`, `#udf`, `#udffile`
  geriye dönük uyumlu; `postMessage` (`udf-js:open`, `request-document`,
  `save`, `export`), `window.UdfJsEditor` API'si, `?embed=1`,
  `?parentOrigin=`, `?returnUrl=`, `?sendOnSave=`, `?source=` desteklenir.
  Sözleşme: `docs/integration.md`.
- **Word:** model tarayıcıda `.docx` olarak yazılır (`@udf-js/docx` + `docx`
  paketi). Paragraf/run biçimleri, tablolar, görseller, antet/alt bilgi ve
  sayfa numarası aktarılır. Gerçek Word liste numaralandırması, sayfa arka planı
  ve WebP görseller desteklenmez.
- **PDF:** model doğrudan tarayıcıda gerçek PDF'e yazılır (`@udf-js/pdf`,
  `pdf-lib` + gömülü Liberation fontları); tarayıcı yazdırma penceresi kullanılmaz.
  Çıktı metni seçilebilir/aranabilir; sayfa numarası (hizalama ve toplam sayfa
  bitleri çözülür), üst/alt bilgi (offset ve `startPage`/`stopPage`), listeler,
  tablolar (iç içe ve birleşik hücreler), PNG/JPEG ve tarayıcıda PNG'ye çevrilen
  GIF/BMP/WebP görseller, `properties/bgImage` antet/arka plan görseli desteklenir.
- Araç çubuğu: geri al/ileri al, biçim, font, punto, renk, **vurgu rengi**,
  hizalama, görsel boyutlandırma, görsel/tablo/paragraf/sayfa sonu, taşı/sil,
  zoom. **Sayfa** paneli özel mm kenar boşlukları, yön ve üst/alt bilgi
  konumlarını; **Sayfa no** paneli hizalama, toplam sayfa, ön/son metin,
  başlangıç numarası ve puntoyu yönetir.
- **Otomatik sayfalama:** blok yükseklikleri önce canvas ile tahmin edilir,
  ardından gerçek DOM yükseklikleri ölçülerek sayfalar kesinleştirilir. Uzun
  **paragraflar satır bazında**, uzun **tablolar satır bazında** bölünür
  (`rowSpan` grupları korunur); elle `pageBreak` korunur. Paragraf parçaları
  düzenlenebilir; düzenleme orijinal metin aralığına geri yazılır ve odak
  kaybında sayfalama yenilenir. Durum çubuğunda “Sayfa X / Y”, önceki/sonraki
  düğmeleri ve sayfa seçme listesi vardır. Sağdaki **Sayfalar** paneli statik
  sayfa thumbnail’ları gösterir; thumbnail’a tıklayınca o sayfaya gidilir.
  Panel dar ekranlarda gizlenir ve durum çubuğundan açılıp kapatılabilir.
- **PDF sayfa planı:** Editör, sayfa planını (`PdfPagePlan`) PDF yazıcısına
  geçirir; paragraf/tablo parçaları PDF’te aynı sayfalara yerleşir. Böylece
  ekran ve PDF sayfa sayısı eşleşir. Plan yoksa yazıcı otomatik sayfalar.
- **Şablon** doğrudan modelden resmî yazı iskeleti açar; UDF turu yoktur.
- Açılan gerçek dosyalardaki dönüşüm uyarıları durum çubuğunda **“N uyarı”**
  olarak gösterilir.
- Tam ekran düzen: üst çubuk/araç çubuğu sabit, yalnız sayfa alanı kayar.
- **Kısayollar:** `Ctrl+S` kaydeder; `Ctrl+Z` / `Ctrl+Shift+Z` / `Ctrl+Y`
  geri/ileri alır; `Ctrl+B/I/U` kalın/italik/altı çizili; `Ctrl+Shift+.` üst
  simge; `Ctrl+Shift+,` alt simge; `Ctrl+\` biçimi temizler; `Ctrl+F` bul ve
  değiştir panelini açar. Yazı düzenlemeleri 800 ms penceresinde tek adımda
  birleşir.
- **Tab ve Enter:** `Tab` gerçek UDF sekme düğümü ekler (odak taşımaz);
  `Shift+Tab` odak gezinmesini korur. `Enter` gövde, üst/alt bilgi ve tablo
  hücresi paragraflarında yeni paragraf açar ve yeni paragrafa odaklanır.
- **Paragraf ekle / girinti:** **Paragraf ekle** yeni paragrafı açar ve imleci
  içine taşır; araç çubuğundaki `⇥` / `⇤` düğmeleri sol girintiyi 18 pt
  artırır/azaltır. Ayrıntılı değerler **Paragraf** panelindedir.
- **Bul ve değiştir:** run düzeyinde değiştirir; eşleşen metnin biçimi korunur,
  kaç değişiklik yapıldığı gösterilir.
- **Zengin metin:** paragraflar run bazlı `<span>` olarak render edilir. Seçili
  metinde kalın/italik/altı çizili/üstü çizili seçime uygulanır; seçim yoksa
  paragrafın tamamına uygulanır. Yapıştırma düz metne indirgenir.
- **Görsel boyutlandırma:** görsel seçilince sağ-alt tutamaçtan sürükleyerek
  veya araç çubuğu kaydırıcısıyla; en-boy oranı korunur.
- **Tablo araçları:** satır üst/alt, sütun sol/sağ ekleme, satır/sütun silme,
  hücreyi temizleme, **hücre arka plan rengi**, **dikey hizalama**,
  **sağdaki hücreyle birleştirme**, **birleşik hücreyi bölme**, **Hücreli /
  Kenarlıksız çerçeve**, kenarlık rengi/kalınlığı ve tabloyu silme. Kenarlıksız
  tablo UDF'ye `border="borderNone"` olarak yazılır; imza bloklarında kullanılır.
  `rowSpan` içeren hücrelerde birleştirme/bölme güvenlik için reddedilir.
- **Üst/alt bilgi:** araç çubuğundan paragraf eklenir ve düzenlenir; seçili
  üst/alt bilgi paragrafı **Sil** ile kaldırılır. **Sayfa no** paneliyle
  üst/alt bilgiye sayfa numarası eklenir; numara editörde, thumbnail’larda,
  PDF ve Word çıktısında görünür. `startPage`/`stopPage` aralıkları korunur.
- **Sayfa yönü:** **Dikey/Yatay** düğmesi `paperOrientation` değerini değiştirir.
- **Kenar boşlukları:** Normal (15 mm), Dar (10 mm) ve Geniş (25 mm) ön ayarları.
- **Metin araçları:** üst/alt simge, biçim temizleme, gerçek UYAP listeleri
  (`Bulleted` / `Numbered`, `ListId`, `ListLevel`).
- **Paragraf paneli:** satır aralığı, önce/sonra boşluk, **sol/sağ/ilk satır
  girintisi** ve aralıkları sıfırlama.
- **Yazdır:** tarayıcı yazdırma görünümünde üst/araç çubukları gizlenir ve
  sayfalar A4 olarak yazdırılır.
- **Şablon galerisi:** **Şablonlar** düğmesi 6 kategoride 35 sentetik şablonu
  aranabilir/filtrelenebilir bir galeride açar; seçilen şablon doğrudan
  düzenlenebilir modele yüklenir.
- **Görünüm:** **Sayfa** / **Genişlik** sığdırma ve %50–%200 hazır zoom
  seviyeleri; `+`/`−` ile ince ayar.
- **Masaüstü (PWA):** `public/manifest.json`, `public/sw.js`, `src/pwa.ts`.
  Chrome/Edge'de “Uygulamayı yükle” ile masaüstü simgesi; çevrimdışı çalışma.
  Odakta ve 30 dakikada bir güncelleme kontrolü; “Yeni sürüm hazır” bandı.
  Sürüm `apps/web-editor/package.json` içinde; `v*` etiketi GitHub Release
  üretir (`.github/workflows/release.yml`).
- **Durum çubuğu:** sayfa sayısı, kelime/karakter sayısı, zoom ve taslak durumu.
- **Otomatik taslak:** model + dosya adı `localStorage`'a 900 ms gecikmeyle
  kaydedilir; yeniden açılışta “Geri yükle / Yoksay” bandı çıkar. Başarılı
  dosya kaydından sonra taslak silinir.
- **Kayıt güvenliği:** Kaydetmeden önce model `validateDocumentModel` ile
  doğrulanır; hata varsa dosya yazılmaz. Kaydedilmemiş değişiklikte
  Yeni/Örnek/Şablon/Aç onay ister; sekme kapanırken uyarı verilir. Aktarılan
  model normalize edilir, geçersiz model boş belgeye dönüşmez.
- Açılan dosyanın `content.xml` dışındaki arşiv girdileri (ör.
  `documentproperties.xml`) kaydetmede korunur.
- Açılan dosya hiç düzenlenmeden kaydedilirse özgün UDF baytları birebir geri
  yazılır; `content.xml` yeniden üretilmez.

## Doğrulama

```bash
pnpm typecheck && pnpm test && pnpm build
pnpm --filter @udf-js/playground demo
```

Elle: **Örnek/Şablon** yükle → **Kaydet** → dosyayı UYAP Editör'de aç.

## Doğrulama durumu

- UYAP Editör **5.4.20** (Linux/Pardus) ile boş, biçimli metin, 3×3 tablo,
  gövde görseli ve hücre içi görsel dosyaları üretilip writer çıktısıyla
  karşılaştırıldı. Tablo ve görsel iskeletleri birebir eşleşiyor.
- **Paragraf sonu:** Writer, paragraf sonu `\n` karakterini son metin aralığına
  dahil eder; UYAP Editör'de cümlenin son karakterine ve satır sonuna imleç
  gelebilmesi için bu gereklidir. Tablo hücresi paragrafları da aynı kuralı izler.
- Ayrıntılar: `docs/format-spec/uyap-uyumluluk-notlari.md`.
- Fixture üretme akışı: `docs/format-spec/uyap-fixture-workflow.md`.

## Bilinen sınırlar

- `content.xml` içindeki **bilinmeyen XML öğeleri** düzenleme sonrası
  korunmaz; bilinen öznitelikler, adlandırılmış stiller (`description` ve
  `FONT_ATTRIBUTE_KEY` dahil), listeler, sayfa numarası ve `content.xml`
  dışındaki arşiv girdileri korunur.
- Editör, tablo hücresi içindeki iç içe tabloyu görsel olarak göstermez; model
  ve yazıcı bu yapıyı korur.
- Karışık sayfa yönü / bölüm bazlı sayfa ayarları henüz yok.
- PDF çıktısı düzenleyici önizlemesine yakındır ama birebir değildir:
  tablo başlık satırı sayfa geçişinde yinelenmez; `rowSpan` hücresi sayfa
  sınırını aşarsa bölünmez; satır içi görseller paragraftan ayrılır; birden
  çok üst/alt bilgi bölümü tek bölüme birleştirilir; modelin temsil etmediği
  bilinmeyen XML/şekil/metin kutuları çizilmez; SVG gömülmez; tam iki yana
  yaslama için Türkçe heceleme yoktur. DOCX dışa aktarma vardır; ancak DOCX
  kendi sayfalamasını yapar ve editör sayfa planını kullanmaz.
- Paragraflar ayrı `contentEditable` öğeleri olduğu için **paragraflar arası
  çoklu metin seçimi** yoktur. `rowSpan` içeren hücrelerde birleştirme/bölme
  reddedilir. Editör WebP/BMP görsellerini UDF için kabul etmez; PDF/DOCX
  dışa aktarma bu biçimleri işleyebilir.
- Büyük belgeler: ZIP açma sınırı 200 MB sıkıştırılmış / 500 MB açılmış,
  XML kaynağı 500 MB, XML düğümü 2 milyon, tek görsel 96 MB. Daha büyük
  dosyalar hata verir.
- Büyük rapor performansı: 1.326 blok ve 120 tablo için yazma ~33 ms, okuma ve
  dönüştürme ~89 ms (Node, sentetik ölçüm).

## Sonraki oturum hedefi

**Amaç:** Web editörünün bitmiş halini teslim etmek.

Öncelikler:

1. **UYAP kara kutu fixture matrisini genişlet:** UYAP Editör 5.4.20 ile
   listeler, sayfa numarası, sayfa sonu ve iç içe tablolar doğrulandı
   (`rapor-fixture.udf`). Adlandırılmış stiller korunuyor; fixture artık sıfır
   dönüşüm uyarısı veriyor. `documentproperties.xml` tek başına editörde
   üretilmedi (kurumsal entegrasyonda gelebilir; yazıcı mevcutsa korur). Kalan:
   karışık yön ve sayfa numarası varyasyonları.
2. **Tam aç/kaydet:** `content.xml` dışındaki arşiv girdileri korunuyor
   (`extraEntries`) ve düzenlenmemiş dosya bayt bayt geri yazılıyor. Kalan:
   düzenleme sonrasında `content.xml` içindeki bilinmeyen XML/öznitelikleri
   kaynak korumalı yazımla korumak.
3. **Editör:** Sayfa numarası paneli, özel sayfa ayarları, paragraf girintileri,
   vurgu, tablo hücresi biçimlendirme/birleştirme/bölme, kayıt doğrulaması ve
   kaydedilmemiş değişiklik koruması tamamlandı. Kalan: paragraflar arası
   çoklu seçim, `rowSpan` hücrelerinde güvenli birleştirme/bölme ve WebP/BMP
   içe aktarma.
4. **Entegrasyon:** Akis ve CDR Analiz için URL handoff, `postMessage` ve
   `window.UdfJsEditor` tamamlandı; sözleşme `docs/integration.md`. Kalan:
   gerçek ana uygulamalarla sürüm matrisi testi.
5. **Uyumluluk:** Üretilen dosyaları UYAP Editör’de açıp doğrula; sürüm
   farklarını belgele.
6. **Güvenlik:** Gerçek hukuki/kişisel `.udf` dosyalarını commit etme.
   `samples/` yalnız yerel inceleme içindir.
7. **Yayın/sürdürülebilirlik:** `v*` etiketiyle release, `CHANGELOG.md`, repo
   içi Playwright e2e (`pnpm e2e`), issue/PR şablonları.
8. **Dışa aktarma:** Tarayıcı içi PDF ve DOCX tamamlandı. Kalan: tablo başlık
   satırının sayfa geçişinde yinelenmesi, `rowSpan` hücrelerinin sayfa sınırında
   güvenli bölünmesi ve DOCX’in editör sayfa planını kullanması.
