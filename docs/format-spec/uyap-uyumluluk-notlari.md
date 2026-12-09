# UYAP uyumluluk notları

Bu belge, UDF-JS'in UYAP Editör ile uyumluluk için doğruladığı yapıları ve
resmî yazı düzeni kararlarını kaydeder. Aşağıdaki yapılar **UYAP Editör 5.4.20**
(Linux/Pardus paketi) ile üretilen boş, metin, tablo ve görsel dosyalarıyla
karşılaştırılmıştır. Karşılaştırma dosyaları yalnız yerel inceleme içindir;
gerçek belgeler repoya eklenmez.

## 1. Boş UYAP belgesi

UDF üretirken kendi `<styles>` ve `<properties>` değerlerini uydurmak yerine
gerçek bir boş UYAP dosyasının yapısı temel alınır:

```xml
<?xml version="1.0" encoding="UTF-8" ?>

<template format_id="1.8" >
<content><![CDATA[
]]></content><properties><pageFormat mediaSizeName="1"
  leftMargin="42.525000000000006" rightMargin="42.525000000000006"
  topMargin="42.525000000000006" bottomMargin="42.52500000000006"
  paperOrientation="1" headerFOffset="20.0" footerFOffset="20.0" /></properties>
<elements resolver="hvl-default" >
<paragraph><content startOffset="0" length="1" /></paragraph>
</elements>
<styles><style name="default" description="Geçerli" family="Dialog" size="12"
  bold="false" italic="false"
  FONT_ATTRIBUTE_KEY="javax.swing.plaf.FontUIResource[family=Dialog,name=Dialog,style=plain,size=12]"
  foreground="-13421773" /><style name="hvl-default" family="Times New Roman"
  size="12" description="Gövde" /></styles>
</template>
```

UDF-JS yazıcısı, belge kendi stillerini tanımlamadığında bu resmî stilleri ve
boş paragraf yapısını birebir üretir.

## 2. Doğrulanmış teknik noktalar

- **Kenar boşlukları punto cinsindendir.** `42.525` punto = 15 mm (1,5 cm).
  Milimetre değerini ham yazmak UYAP'ta belgeyi dar gösterir.
- **`paperOrientation`:** `1` dikey, `0` yatay.
- **Boş paragraf:** Metin havuzunda tek `\n` bulunur; paragraf bunu
  `startOffset` + `length="1"` ile doğrudan referanslar. `\u200B` gerekmez.
- **Paragraf sonu:** Dolu paragraflarda da paragraf sonu `\n` karakteri son
  metin aralığına dahil edilir. UDF-JS yazıcısı, son metin run'ına `\n` ekler;
  böylece UYAP Editör'de imleç cümlenin son karakterine ve satır sonuna
  gelebilir. Tablo hücresi paragrafları da aynı kuralı izler.
- **Sayfa sonu:** UYAP 5.4.20, `<page-break>` içinde tek satırlık bir paragraf
  yazar:
  `<page-break><paragraph><content startOffset="…" length="1" /></paragraph></page-break>`.
  Boş `<page-break/>` bu sürümde sayfa kırmıyor; yazıcı da iç paragraflı
  biçimi üretir.
- **Paragraf aralığı:** Resmî şablon `SpaceAbove` / `SpaceBelow` ve
  `LineSpacing="0.08"` kullanır. `SpaceBefore` / `SpaceAfter` + 1.15 UYAP'ta
  fazla aralık üretebilir.
- **Satır aralığı birimi:** `LineSpacing` tek aralığa eklenen değerdir;
  `0.08` → 1.08 satır. Okuyucu modele `1 + değer` olarak aktarır, yazıcı
  `değer - 1` yazar.
- **Asılı girinti:** `Hanging`, devam satırlarının `LeftIndent` üzerine eklenen
  girintisidir. Model bunu `leftIndent = LeftIndent + Hanging` ve
  `firstLineIndent = FirstLineIndent - Hanging` olarak temsil eder.
- **Antet/arka plan:** `properties/bgImage` içindeki `bgImageData` tam sayfa
  antet görselidir; kenar payları `bgImageLeftMargin`, `bgImageUpMargin`,
  `bgImageRigtMargin` (UYAP yazımı) ve `bgImageBottomMargin` ile verilir.
  Modelde `background` olarak korunur; editör ve PDF sayfanın arkasına çizer.
- **Görseller:** `<image imageData="...">` öğesi `<paragraph>` içinde
  bulunmalıdır; doğrudan `elements`, `cell` veya `header` altına konmamalıdır.
  Gövde görseli paragrafında `Alignment` özniteliği yoktur.
- **Görsel yer tutucusu:** UYAP metin havuzunda görsel için `\uFFFC` değil,
  **`¸` (U+00B8)** karakterini kullanır; görselin `length` değeri 1'dir.
- **Hücre içi görsel:** Görselden önce bir `<space ... length="1" />` düğümü
  bulunur. Paragraf, `space` ve `content` düğümleri
  `Alignment="0" LeftIndent="3.0" RightIndent="1.0"` taşır.
- **Boş tablo hücresi:** Metin havuzunda boşluk + satır sonu bulunur; hücre
  `<content ... length="2" />` ile bunu referanslar. Hücre paragrafı ve içerik
  `LeftIndent="3.0" RightIndent="1.0"` taşır.
- **Tablolar:** `tableName="Sabit"`, `columnCount`, tam sayı `columnSpans` ve
  `border="borderCell"` kullanılır; hücrelerde ek border özniteliği yoktur.
- **Tablo sonrası:** Belgenin sonunda tablo varsa UYAP bir düzenlenebilir
  paragraf ekler.
- **Listeler:** Madde işaretli öğe
  `Bulleted="true" BulletType="BULLET_TYPE_ELLIPSE" ListLevel="1" ListId="1"
  LeftIndent="25.0"`; numaralı öğe
  `Numbered="true" NumberType="NUMBER_TYPE_NUMBER_DOT"` taşır. `ListId` ardışık
  öğeleri gruplar. Model, okuyucu, yazıcı ve editör bu alanları destekler.
- **Sayfa numarası:** Alt bilgi öğesi `pageNumber-spec="BSP32_40"`,
  `pageNumber-color`, `pageNumber-fontFace`, `pageNumber-fontSize`,
  `pageNumber-foreStr` ve `pageNumber-pageStartNumStr` öznitelikleriyle alanı
  tanımlar. Bu öznitelikler opak olarak modele alınır ve kaydetmede korunur;
  UYAP'ta "Sayfa 1" biçiminde görünür.
- **İç içe tablo:** `<table>`, bir `<cell>` içinde paragraftan sonra doğrudan
  yer alabilir. Okuyucu ve yazıcı bu yapıyı korur; editör hücre içinde yalnız
  paragraf ve görsel gösterir.

## 3. Resmî yazı düzeni

- A4 dikey, Times New Roman 12 pt, siyah.
- 15 mm kenar boşluğu.
- 1,25 cm ilk satır girintisi, iki yana yaslı gövde.
- Muhatap ortalanmış, kalın, büyük harf.
- Tarih ve imza sağa yaslı.
- `Ek:` listesi solda.
- Tek sayfada sayfa numarası yok; alt bilgiye uygulama adı/sürümü yazılmaz.

## 4. Görsel desteği

UDF-JS, `imageData` içinde gömülü PNG/JPEG/GIF görselleri destekler:

- Gövde görseli,
- Tablo hücresi içi görsel,
- Hücre genişliğine göre otomatik küçültme,
- Görsel seçildiğinde genişlik kaydırıcısı.

Okuyucu ayrıca base64 içindeki satır sonlarını/boşlukları, `data:image/...`
önekini, eksik dolguyu ve BMP/WebP görüntülemeyi tolere eder.

## 5. Açık kalanlar

- `content.xml` içindeki bilinmeyen XML düğümlerinin/özniteliklerinin kayıpsız
  korunması.
- İç içe tablolar ve çok büyük raporlarda tam aç/kaydet doğrulaması.
- Gerçek UYAP Editör sürümleriyle otomatik uyumluluk testi.

## 6. Arşiv girdilerinin korunması

`content.xml` dışındaki arşiv girdileri (ör. `documentproperties.xml`) artık
kaydetmede korunur. Okuyucu tüm girdileri `entries` olarak döndürür; yazıcı
`extraEntries` seçeneğiyle bu girdileri yeniden üretilen `content.xml` ile
birlikte yazar. `content.xml` her zaman modelden yeniden üretilir ve bu ad
üzerinden geçersiz kılınamaz.

Bir dosya hiç düzenlenmeden kaydedilirse editör özgün arşiv baytlarını birebir
geri yazar; bu durumda `content.xml` yeniden üretilmez ve bilinmeyen XML de
korunur. Düzenleme yapıldığında `content.xml` modelden üretilir.

## 7. Fixture matrisi (UYAP Editör 5.4.20)

`rapor-fixture.udf` (yalnız yerel inceleme içindir, repoya eklenmez) UYAP
Editör 5.4.20 ile üretildi ve şu yapıları içerir:

- Üst bilgi: "Bilirkişi Raporu — Örnek Kurum".
- Madde işaretli liste (3 öğe) ve numaralı liste (3 öğe).
- 3×3 tablo; son hücrede iç içe tablo.
- Sayfa kesmesi (2 sayfa).
- Alt bilgide sayfa numarası: `pageNumber-spec="BSP32_40"`,
  `pageNumber-foreStr="Sayfa "`.

Doğrulama:

- Okuyucu → model → yazıcı turu sonrasında 6 liste paragrafı, `Bulleted` ve
  `pageNumber-spec` korunur.
- Üretilen `roundtrip-out.udf` UYAP Editör 5.4.20'de açıldı: listeler, iç içe
  tablo, üst bilgi ve "Sayfa 1/2" sayfa numarası doğru göründü.
- Boş `<page-break/>` sayfa kırmadı; `<page-break><paragraph>…</paragraph>`
  biçimi 2 sayfa üretti. Yazıcı bu biçimi üretir.
- **Bilirkişi Raporu** şablonu tek sayfada üst bilgi, 8 bölüm, listeler, tablo
  ve "Sayfa 1" alt bilgisiyle açıldı.

Not: UYAP Editör 5.4.20 tek başına `documentproperties.xml` üretmedi; bu girdi
kurumsal UYAP entegrasyonunda gelebilir. Yazıcı, dosyada mevcutsa bu girdiyi
`extraEntries` ile korur.

- Adlandırılmış stiller (`description` ve `FONT_ATTRIBUTE_KEY` dahil) modele
  alınır ve kaydetmede korunur; `rapor-fixture.udf` artık sıfır dönüşüm uyarısı
  veriyor.
- Büyük rapor performansı (sentetik): 1.326 blok ve 120 tablo için yazma ~33 ms,
  okuma/dönüştürme ~89 ms.
- Karışık sayfa yönü / bölüm bazlı sayfa ayarları henüz modellenmiyor.
