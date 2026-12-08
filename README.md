# Morse Light

**Türkçe** · [English](#english)

Işıkla Mors kodu gönder ve al. Arkadaşlarla gizli bir "ışık dili": mesajı ekran flaşı olarak
göster, GIF olarak paylaş, karşı tarafta kamerayla canlı oku. Kurulumdan sonra tamamen internetsiz
çalışan bir PWA'dır.

## Özellikler

- **Gönder:** ekran flaşı (her gönderim 1 saniyelik bir ön sinyalle başlar), altında veri şeridi olan çift
  katmanlı GIF, Mors metnini kopyalama, isteğe bağlı şifreli mesaj (parola ile).
- **Al:** kamera yanıp sönen ışığı izler ve canlı çözer.
- **Çöz:** GIF, ekran görüntüsü veya video yükle ya da Mors metni yapıştır.
- Türkçe ve İngilizce arayüz, koyu tema, çevrimdışı çalışma.

## Kullanım

1. **Gönder:** metni yaz, hızı seç, "Işıkla gönder" ile ekranı yak-söndür ya da "GIF oluştur" ile GIF hazırla,
   sonra "GIF paylaş" veya "GIF indir". Şifreli mesaj için önce **Kripto** modunu seç, sonra parolayı gir;
   karşı taraf aynı parolayı girmelidir.
2. **Al:** kamerayı ışığa tut, ışığı izlet; çözülen metin canlı akar.
3. **Çöz:** aldığın GIF'i, ekran görüntüsünü ya da videoyu yükle; GIF'teki veri şeridi okunur.
   Ya da Mors metnini (`... --- ...`) yapıştır.

## Çevrimdışı ve kurulum

İlk yüklemeden sonra tüm dosyalar önbelleğe alınır; uçak modunda da açılır. Tarayıcının
"Ana ekrana ekle / Uygulamayı yükle" seçeneğiyle uygulama gibi kurulur. Yeni sürüm hazır olduğunda küçük bir
"Yenile" bildirimi çıkar; sayfa sen istemeden yenilenmez.

## Gizlilik

Ağ isteği yok, analitik yok, sunucu yok. Kamera görüntüsü ve mesajlar cihazından çıkmaz.

## Kripto uyarısı

Şifreleme **eğlence içindir**. Gizlilik, paylaştığınız parolanın gücünden gelir. Denetlenmemiştir;
ciddi hiçbir şey için kullanma. Ayrıntı: [FORMATS.md](FORMATS.md).

## Bilinen sınırlar

- Kamerayla okuma en fazla ~15–20 WPM'de güvenilirdir.
- GIF'teki veri şeridi yaklaşık %40 ölçeğe kadar okunur.
- Sohbet uygulamaları GIF'i videoya çevirebilir; Çöz sekmesi videoları ve ekran görüntülerini de kabul eder.

## Geliştirme

```
npm ci
npm run dev          # geliştirme sunucusu
npm test             # birim testleri
npm run build        # üretim derlemesi (dist/)
npm run test:dist    # derleme sonrası PWA / çevrimdışı denetimleri
npm run icons        # simgeleri yeniden üret
```

Biçimler: [FORMATS.md](FORMATS.md). Lisans: MIT.

---

## English

Send and receive Morse code by light. A little secret "light language" for friends: flash your
message on the screen, share it as a GIF, and read it live with the camera on the other side. A PWA
that works fully offline after the first load.

### Features

- **Send:** screen flash (every transmission starts with a 1-second preamble), a dual-layer GIF with a
  data strip under the light, copy the Morse text, optional password encryption.
- **Receive:** the camera tracks a blinking light and decodes it live.
- **Decode:** load a GIF, screenshot or video, or paste Morse text.
- Turkish and English UI, dark theme, offline.

### How to use

1. **Send:** type text, pick a speed, press "Send by light" (screen flash), or "Create GIF" and then
   "Share GIF" or "Download GIF". To encrypt, first select **Crypto** mode, then enter a password; the
   receiver needs the same password.
2. **Receive:** point the camera at the light and let it lock on; decoded text streams in live.
3. **Decode:** load the GIF, screenshot or video you received (the GIF's data strip is read), or
   paste Morse text (`... --- ...`).

### Offline and install

After the first load every file is cached, so it opens in airplane mode. Use your browser's "Add
to Home Screen / Install app" to install it. When a new version is ready, a small "Reload" banner
appears; the page never reloads on its own.

### Privacy

No network requests, no analytics, no server. Camera frames and messages never leave your device.

### Crypto disclaimer

Encryption is **for fun**. Secrecy comes from the shared password. It is not audited; do not use it
for anything serious. Details: [FORMATS.md](FORMATS.md).

### Known limits

- Camera reading is reliable up to about 15–20 WPM.
- The GIF data strip stays readable down to about 40 % scale.
- Chat apps may convert a GIF to video; the Decode tab accepts videos and screenshots too.

### Development

```
npm ci
npm run dev          # dev server
npm test             # unit tests
npm run build        # production build (dist/)
npm run test:dist    # post-build PWA / offline checks
npm run icons        # regenerate icons
```

Formats: [FORMATS.md](FORMATS.md). License: MIT.
