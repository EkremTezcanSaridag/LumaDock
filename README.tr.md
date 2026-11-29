<p align="center"><img src="assets/icon-256.png" width="120" alt="Robo"></p>

<h1 align="center">LumaDock</h1>
<p align="center"><b>Windows için yerel yapay zeka monitörüne ve masaüstü asistanına sahip Dynamic Island.</b><br>
Robo; Claude Code, ChatGPT, Claude ve Codex oturumlarını izler, tek tıkla onay ister ve işlemler bittiğinde size haber verir.</p>

<p align="center">
  <b>🧪 Açık Beta</b> · Windows 10 & 11 · macOS (Apple Silicon & Intel) · Ücretsiz ve Açık Kaynak<br>
  <a href="README.md">🇬🇧 English Documentation</a>
</p>

<p align="center">
  <img src="docs/screenshots/tr/island-home.png" width="840" alt="LumaDock Dynamic Island Ana Ekran">
</p>

---

## Arayüz Önizlemesi

<table>
  <tr>
    <td width="50%" align="center">
      <b>Kompakt Ada & Canlı Bölünmüş Durum</b><br><br>
      <img src="docs/screenshots/tr/island-pill.png" alt="Kompakt Ada Kapsülü">
    </td>
    <td width="50%" align="center">
      <b>Uygulamalar Dizini</b><br><br>
      <img src="docs/screenshots/tr/island-apps.png" alt="Uygulamalar Dizini">
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <b>GitHub Merkezi, Seriler & Yerel Git</b><br><br>
      <img src="docs/screenshots/tr/island-github.png" alt="GitHub Merkezi">
    </td>
    <td width="50%" align="center">
      <b>Şifreli 2FA Kasası & QR Tarayıcı</b><br><br>
      <img src="docs/screenshots/tr/island-vault.png" alt="2FA Kasası">
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <b>Pencere Stüdyosu, Kesit & Profiller</b><br><br>
      <img src="docs/screenshots/tr/island-studio.png" alt="Pencere Stüdyosu">
    </td>
    <td width="50%" align="center">
      <b>Geliştirici Araçları (API, Cron & Regex)</b><br><br>
      <img src="docs/screenshots/tr/island-devtools.png" alt="Geliştirici Araçları">
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <b>Ayarlar & Canlı Siber-Bot Gardırobu</b><br><br>
      <img src="docs/screenshots/tr/settings-wardrobe.png" alt="Ayarlar Gardırop">
    </td>
    <td width="50%" align="center">
      <b>Yapay Zeka Asistan Bağlantıları</b><br><br>
      <img src="docs/screenshots/tr/settings-connections.png" alt="Yapay Zeka Bağlantıları">
    </td>
  </tr>
</table>

---

## Genel Bakış

LumaDock, Apple'ın popüler "Dynamic Island" (Dinamik Ada) deneyimini Windows 10 ve 11 masaüstünüze getirir. Yerel Windows UI Otomasyonu ve sistem kancalarıyla (hooks) güçlendirilen LumaDock, dikkatinizi dağıtmadan ve karmaşık API anahtarlarına gerek kalmadan arka plandaki yapay zeka ajanlarınızı ve sohbetlerinizi yönetmenizi sağlar.

### Öne Çıkan Özellikler

| Özellik | Açıklama |
| --- | --- |
| **Canlı Yapay Zeka Takibi** | Terminalde çalışan Claude Code ve Codex işlemlerini (okunan dosyalar, yapılan düzenlemeler, çalıştırılan komutlar) anlık olarak adada gösterir. Ada; meşgul, tamamlandı ve hata durumlarına göre parlar. |
| **Sıfır Yapılandırma ile Web AI Monitörü** | ChatGPT ve Claude sekmelerini yerel Windows UI Otomasyonu ile izler. Tarayıcı eklentisi veya API anahtarı gerekmez. Trafik ışığı göstergesi üretim durumunu ve soruları bildirir. |
| **Tek Tıkla Komut Onayı** | Claude Code CLI bir komut çalıştırmak istediğinde (`npm install` vb.) doğrudan Dynamic Island üzerinden "Onayla" veya "Reddet" diyebilirsiniz. |
| **Robo Buddy & "Benim İçin Düzelt"** | Robo maskotunu ekrandaki herhangi bir pencerenin veya hata mesajının üzerine sürükleyin. Robo ekran bağlamını inceler, bağlı AI ile hatayı tespit eder ve onayınızla kodu doğrudan dosyaya yazar. |
| **Kota Göstergesi** | Anthropic Claude 5 saatlik kullanım kotasını dairesel bir ilerleme halkası olarak canlı takip eder. |
| **Dahili Masaüstü Araçları** | Spotify kontrolcüsü ve canlı LRC sözleri, Pomodoro + çoklu sayaçlar & ortam sesleri, akıllı pano (JWT/JSON/TS/Tailwind/QR/OCR), notlar ve To-Do. |
| **GitHub Merkezi & CI Analizi** | Canlı katkı haritası ve seriler (PAT, `gh` CLI veya herkese açık profil), inceleme bekleyen PR'lar, son yıldızlar, hatalı Actions CI logu -> AI aktarım ve Uptime izleyici. |
| **2FA Kasası & Dev Araçları** | Çevrimdışı şifreli TOTP (ekrandan QR okuma ve AES-256-GCM `.lumavault` yedekleme), API istemcisi, Webhook dinleyici, Cron/Regex test, Port/Docker/SSH Tünelleri ve Dosya Kilitleri. |
| **Pencere Stüdyosu, Kesit & Ses** | Çizim/Sansür destekli Ekran Kesiti (Kutu, Ok, Adım `1,2,3`, Bulanıklaştırma, Sabitleme, OCR/AI), Renk Seçici & Cetvel, Mikrofonlu Ekran Kaydedici ve Uygulama Bazlı Ses Mikseri. |
| **Özel Ayarlar Uygulaması** | Canlı maskot önizlemesi, açık/koyu tema, özel HEX Buddy renkleri, ses paketleri ve SHA-256 doğrulamalı otomatik güncelleyici. |

---

## Hızlı Başlangıç

### Windows
1. [Releases](../../releases/latest) sayfasından **`LumaDock-Setup-1.3.0-beta.1-x64.exe`** (kurulum) veya **`LumaDock-1.3.0-beta.1-win-x64.zip`** (taşınabilir) dosyasını indirin.
2. Kurulumu çalıştırın ya da arşivi çıkartıp **`LumaDock.exe`** dosyasını başlatın.
3. *(Windows SmartScreen uyarısı çıkarsa **Ek bilgi → Yine de çalıştır** seçeneğine tıklayın).*

### macOS
1. [Releases](../../releases/latest) sayfasından **`LumaDock-1.3.0-beta.1-mac-arm64.dmg`** (Apple Silicon) veya **`LumaDock-1.3.0-beta.1-mac-x64.dmg`** (Intel) dosyasını indirin.
2. **`LumaDock`** uygulamasını **Applications (Uygulamalar)** klasörüne sürükleyin.
3. *(İmzasız derleme olduğu için ilk açılışta sağ tık → **Aç** yapın veya **Sistem Ayarları → Gizlilik ve Güvenlik** altından izin verin).*

### Kısayollar ve Kontroller

* **`Ctrl + Alt + T`**: Dynamic Island'ı açar / kapatır.
* **`Ctrl + Alt + Space`**: Hızlı Komut Paleti (Uygulamalar, SSH, Projeler, Hesaplama, Döviz & Renkler).
* **`Ctrl + Alt + 1..8`**: Hızlı uygulama kısayolları (Ana Ekran, Spotify, AI Monitör, Odak, Pano/QR/OCR, Notlar, GitHub, Hava).
* **`Ctrl + Alt + S`**: Ekran Kesiti (Çizim, Sansürleme, Ekrana Sabitleme, Çerçeveli kopya, OCR veya AI'ya sor).
* **`Ctrl + Alt + P`**: Aktif pencereyi her zaman üstte sabitler / çözer.
* **`Ctrl + Alt + H`**: Gizlilik Paylaşım Kalkanını açar / kapatır.
* **Sistem Tepsisi (Tray)**: Görev çubuğunun sağ altındaki Robo simgesine sağ tıklayarak başlangıçta çalıştırma ayarını yapabilirsiniz.
* **`CHECK-WINDOWS.cmd`**: Açık olan yapay zeka pencerelerinin Windows UI Otomasyon erişilebilirliğini doğrular.

---

## Geliştirme ve Kaynak Koddan Çalıştırma

### Gereksinimler

* [Node.js](https://nodejs.org) (v18 veya üzeri önerilir)
* Windows 10 veya 11 (PowerShell 5.1+)

### Yerel Kurulum

```powershell
# Depoyu klonlayın
git clone https://github.com/WhoIsMrSentry/LumaDock.git
cd LumaDock

# Bağımlılıkları yükleyin
npm ci

# Testleri çalıştırın (58 adet birim ve entegrasyon testi)
npm test

# LumaDock'u geliştirici modunda başlatın
npm start
```

### İsteğe Bağlı Codex Desteği

OpenAI Codex entegrasyonunu etkinleştirmek için:
```powershell
npm install @openai/codex --include=optional
```

### Testleri Çalıştırma

```powershell
npm test
```

Windows UI Otomasyon köprüsünü doğrudan test etmek için:
```powershell
npm run check:windows
```

---

## Gizlilik Odaklı Mimari

LumaDock tamamen yerel bilgisayarınızda çalışır:
* Harici bir sunucuya telemetri veya hesap verisi gönderilmez.
* Claude Code ve terminal izleme mekanizmaları yalnızca yerel `localhost` soketleri üzerinden haberleşir.
* Tarayıcı monitörü, tarayıcı şifrelerinize veya çerezlerinize dokunmadan doğrudan Microsoft Windows UI Automation (`System.Windows.Automation`) üzerinden yerel pencere öğelerini okur.

---

## Lisans

MIT Lisansı. [SentryCoderDev](https://github.com/WhoIsMrSentry) tarafından geliştirilmekte ve sürdürülmektedir.
