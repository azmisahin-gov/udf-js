# UDF nasıl çalışır?

Bu belge, UDF dosya yapısını sezgisel olarak açıklar. Amaç resmî bir şema
tanımlamak değil, dosyanın neden bu şekilde okunup yazıldığını anlaşılır
kılmaktır. Ayrıntılı kanıt notları için
[gözlemlenen yapılar](./observed-structures.md) belgesine bakın.

## 1. UDF bir ZIP arşividir

Bir `.udf` dosyası, uzantısı farklı olsa da aslında bir ZIP paketidir. İçinde
genellikle şu girdiler bulunur:

```text
belge.udf (ZIP)
└── content.xml
```

Bazı sürümlerde `documentproperties.xml` gibi ek girdiler de görülür. UDF-JS
bilinmeyen arşiv girdilerini silmez; bayt düzeyinde korur.

## 2. content.xml yapısı

Gözlemlenen temel iskelet şöyledir:

```xml
<template format_id="1.8">
  <content><![CDATA[ ...tüm metin... ]]></content>
  <properties>
    <pageFormat ... />
  </properties>
  <elements resolver="hvl-default">
    <!-- paragraf, tablo, görsel, üstbilgi, altbilgi, sayfa sonu -->
  </elements>
  <styles>
    <style name="default" ... />
    <style name="hvl-default" ... />
  </styles>
</template>
```

### `content` — metin havuzu

Belgedeki bütün yazılar tek bir metin havuzunda tutulur. Paragraflar ve tablo
hücreleri kendi metinlerini taşımaz; havuza **offset** ile başvurur:

```xml
<paragraph Alignment="0">
  <content startOffset="0" length="4" bold="true" />
</paragraph>
```

Bu, `content` havuzunun ilk 4 karakterini (`T.C.`) kalın olarak gösterir.
UDF-JS offsetleri **Unicode kod noktası** olarak yorumlar. Bazı dosyalar için
UTF-16 uyumluluk modu ayrıca seçilebilir.

> Önemli: Metni değiştirdiğinizde offsetler de değişir. Bu yüzden kaynak
> korumalı düzenleme, metin havuzunu ve tüm aralıkları birlikte günceller.

### `elements` — belge sırası

Belgenin görünen yapısı burada sıralanır:

- `paragraph` — paragraf ve içindeki `content`/`tab` aralıkları.
- `table` → `row` → `cell` — iç içe tablolar.
- `image` — Base64 gömülü görsel ve yerleşim bilgisi.
- `header` / `footer` — üstbilgi ve altbilgi; sayfa numarası öznitelikleri.
- `page-break` — sayfa sonu.

### `properties/pageFormat` — sayfa ayarları

Kağıt boyutu, yön ve kenar boşlukları burada tutulur. Gözlemlenen dosyalarda
değerlerin birimleri ve bazı enum kodları kesinleşmediği için UDF-JS bunları
ham değer olarak saklar ve yalnızca doğrulanmış dönüşümleri uygular.

### `styles` — yazı stilleri

`default` ve `hvl-default` gibi adlandırılmış stiller bulunur. `elements`
düğümündeki `resolver` özniteliği hangi stilin temel alındığını belirtir.

## 3. Neden kaynak korumalı düzenleme?

Bir UDF dosyasını tamamen yeniden üretmek, doğrulanmamış öznitelikleri
kaybetme riski taşır. UDF-JS bu nedenle iki yol izler:

1. **Kaynak korumalı düzenleme** — yalnızca metin havuzu ve ona bağlı
   offsetler güncellenir; bilinmeyen XML düğümleri ve diğer arşiv girdileri
   olduğu gibi kalır.
2. **Yeni belge yazımı** — normalize edilmiş modelden sıfırdan UDF 1.8
   üretilir. Bu yol, desteklenmeyen yapıları varsayılan olarak reddeder.

İkisi karıştırılmamalıdır: `writeUdf` yüklenmiş bir dosyayı düzenlemez; yeni
bir dosya üretir.

## 4. Bilinmeyen alanlar

Formatın bazı ayrıntıları (offset birimi, bazı enum kodları, sayfa numarası
bitleri, ölçü birimleri) resmî olarak doğrulanmamıştır. UDF-JS bu değerleri
tahmin etmek yerine saklar ve gerektiğinde uyarı üretir. Bu, veri kaybını
önlemek için bilinçli bir tercihtir.

## 5. Doğrulama sınırı

Başarılı bir TypeScript derlemesi veya ZIP üretimi, dosyanın UYAP Editör’de
sorunsuz açılacağını kanıtlamaz. Üretilen belgeleri resmî kullanımdan önce
hedef UYAP Editör sürümünde açıp doğrulayın.
