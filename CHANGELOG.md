# Değişiklik Günlüğü

Bu dosya kullanıcıya görünen önemli değişiklikleri özetler. Sürüm numarası
`apps/web-editor/package.json` içinde tutulur; `v*` etiketi GitHub Release üretir.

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
