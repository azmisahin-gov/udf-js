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
- **Sayfa sonu:** Boş `<page-break/>` öğesi kullanılmalıdır. Paragraf içine
  sarmak UYAP editöründe sayfa kırmıyor.
- **Paragraf aralığı:** Resmî şablon `SpaceAbove` / `SpaceBelow` ve
  `LineSpacing="0.08"` kullanır. `SpaceBefore` / `SpaceAfter` + 1.15 UYAP'ta
  fazla aralık üretebilir.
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
- Seçime göre kalın/italik gibi aralık bazlı biçimlendirme.

## 6. Arşiv girdilerinin korunması

`content.xml` dışındaki arşiv girdileri (ör. `documentproperties.xml`) artık
kaydetmede korunur. Okuyucu tüm girdileri `entries` olarak döndürür; yazıcı
`extraEntries` seçeneğiyle bu girdileri yeniden üretilen `content.xml` ile
birlikte yazar. `content.xml` her zaman modelden yeniden üretilir ve bu ad
üzerinden geçersiz kılınamaz.

Bir dosya hiç düzenlenmeden kaydedilirse editör özgün arşiv baytlarını birebir
geri yazar; bu durumda `content.xml` yeniden üretilmez ve bilinmeyen XML de
korunur. Düzenleme yapıldığında `content.xml` modelden üretilir.
