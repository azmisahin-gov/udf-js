# UYAP Editör fixture üretim akışı (kara kutu)

Bu belge, UYAP Editör'ün ürettiği UDF yapılarını gözlemlemek için kullanılan
yöntemi kaydeder. **Binary decompile edilmez**; uygulama kullanıcı gibi
çalıştırılır ve yalnızca ürettiği dosyalar incelenir.

## 1. Resmî paket

- Windows/macOS/Pardus sürümleri: https://uyap.gov.tr/Uyap-Editor
- Linux/Pardus amd64 (5.4.20):
  `https://rayp.adalet.gov.tr/resimler/2/dosya/uyapeditor_5.4.20_amd64.zip`

Paket bir `.deb` içerir; uygulama `usr/share/UYAPEditor/` altına kurulur.

## 2. Gereksinimler

- Debian/Ubuntu benzeri Linux, x86_64.
- **Java 8–14** (uygulama 21'i reddeder). Temurin 11 kullanılabilir.
- `Xvfb`, `openbox`, `xdotool`, `imagemagick`, `dpkg-deb`.

```bash
sudo apt-get install -y openjdk-21-jre xvfb openbox xdotool imagemagick x11-utils
# Temurin 11 (Java 11) — uygulamanın istediği aralık
curl -sL "https://api.adoptium.net/v3/binary/latest/11/ga/linux/x64/jre/hotspot/normal/eclipse" -o /tmp/temurin11.tar.gz
mkdir -p /tmp/temurin11 && tar -xzf /tmp/temurin11.tar.gz -C /tmp/temurin11 --strip-components=1
```

## 3. Kurulum ve çalıştırma

```bash
cd /tmp
curl -sL "https://rayp.adalet.gov.tr/resimler/2/dosya/uyapeditor_5.4.20_amd64.zip" -o uyapeditor.zip
python3 -c "import zipfile; zipfile.ZipFile('uyapeditor.zip').extract('uyapeditor_5.4.20_amd64.deb','.')"
mkdir -p uyap-editor && dpkg-deb -x uyapeditor_5.4.20_amd64.deb uyap-editor

Xvfb :99 -screen 0 1400x1000x24 &
DISPLAY=:99 openbox &
cd /tmp/uyap-editor/usr/share/UYAPEditor
CP=$(ls *.jar | tr '\n' ':')
DISPLAY=:99 /tmp/temurin11/bin/java -Xmx512m \
  --add-opens java.base/java.util=ALL-UNNAMED \
  --add-opens java.base/java.lang=ALL-UNNAMED \
  --add-opens java.base/java.lang.reflect=ALL-UNNAMED \
  --add-opens java.base/java.text=ALL-UNNAMED \
  --add-opens java.base/java.math=ALL-UNNAMED \
  --add-opens java.base/java.io=ALL-UNNAMED \
  --add-opens java.base/java.net=ALL-UNNAMED \
  --add-opens java.base/java.nio=ALL-UNNAMED \
  --add-opens java.base/java.util.concurrent=ALL-UNNAMED \
  --add-opens java.base/java.util.concurrent.atomic=ALL-UNNAMED \
  --add-opens java.base/sun.nio.ch=ALL-UNNAMED \
  --add-opens java.desktop/java.awt=ALL-UNNAMED \
  --add-opens java.desktop/java.awt.font=ALL-UNNAMED \
  --add-opens java.desktop/javax.swing=ALL-UNNAMED \
  -cp "$CP" tr.com.havelsan.uyap.system.editor.common.WPAppManager \
  getNewWPInstance EDITOR_TYPE_DOCUMENT
```

`EDITOR_TYPE_TEMPLATE` şablon modunu açar. Açılışta çıkan sürüm notları
penceresini **“Tekrar Gösterme ve Kapat”** ile kapatın.

## 4. Fixture üretimi

- **Ekle** sekmesi (Alt+E): Tablo, Resim, Sayfa Kesmesi, Üst/Alt Yazı, Sayfa
  Numarası.
- Metin ve biçim için Giriş/Biçim sekmelerini kullanın.
- Yalnızca **sentetik** içerik üretin; gerçek kişi/kurum/hukuki belge kullanmayın.
- Kaydetmek için `Ctrl+S`. Dosya seçici yol ayırıcılarını temizleyebilir; basit
  bir dosya adıyla kaydedip sonra `samples/uyap-5.4.20/` altına taşıyın.

## 5. Karşılaştırma

- UDF'yi `readUdf` ile açın; `originalContentXml` üzerinden CDATA ve
  `imageData` alanlarını kısaltarak yapıyı okuyun.
- Tablo, hücre, paragraf ve görsel iskeletini `writeUdf` çıktısıyla karşılaştırın.
- Bulunan farkları `packages/writer/src/index.test.ts` içine regresyon testi
  olarak ekleyin.

## 6. Kurallar

- Binary decompile etmeyin, kod/asset kopyalamayın.
- Gerçek hukuki/kişisel `.udf` dosyalarını repoya eklemeyin;
  `samples/**/*.udf` gitignore içindedir.
- Üretilen dosyaları UYAP Editör'de açıp doğrulayın.
