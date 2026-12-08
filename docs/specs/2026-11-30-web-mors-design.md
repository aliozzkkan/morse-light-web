# Web Mors Feneri — Tasarım

Tarih: 2026-11-30 · Durum: onaylandı (2026-11-30)

## Amaç ve neden

Mevcut iOS uygulamasının **internetsiz çalışan, açık kaynak bir web sürümü**. Arkadaşlar arasında eğlence için kullanılacak ve GitHub'da açık kaynak olarak yayınlanacak.

Kullanıcı şunları yapabilmeli:

1. **Okuma:** Biri fener veya ekran ışığıyla mors gönderirken kamerayla bakar. Uygulama ışık kaynağını kendisi bulup takip eder, ışığı çözer ve metni ekrana yazar.
2. **Gönderme:** Yazdığı metni ekranda yanıp sönen ışık olarak oynatır.
3. **Paylaşma:** Mesajı, mesajlaşma uygulamalarında bozulmayan bir **çift katmanlı GIF** ya da **kopyala-yapıştır mors metni** olarak gönderir.
4. **Kripto mors:** Mesajı bir şifreyle şifreler. Işık, GIF ve metin şifreli veriyi taşır. Şifreyi bilmeyen kişi, uygulamaya sahip olsa bile içeriği okuyamaz.

## Hedefler

- İlk açılıştan sonra tamamen internetsiz çalışan bir PWA (telefona "Ana ekrana ekle" ile kurulabilir).
- Telefonda (iOS Safari, Android Chrome) ve masaüstünde çalışır.
- Kamerayla okuma ışık kaynağını otomatik bulur ve takip eder. Kullanıcı isterse dokunarak kaynağı elle seçebilir.
- Paylaşılan GIF, WhatsApp/Telegram gibi uygulamalar onu videoya çevirse, sıkıştırsa ya da sadece ilk karesini gösterse bile çözülebilir.
- Kripto gerçek şifrelemeye dayanır, alfabeyi gizlemeye dayanmaz.

## Hedef dışı

- MP4/video dışa aktarma (kullanıcı pratik bulmadı).
- Sunucu, hesap, analitik, reklam ya da herhangi bir ağ çağrısı.
- iOS uygulamasındaki grup sohbeti, liderlik tablosu, Game Center, rozetler, ses/mikrofonla çözme gibi özellikler.
- Ciddi tehdit modellerine karşı güvenlik iddiası (README bunu açıkça belirtir).

## Başarısızlık sayılacak durumlar (anti-hedefler)

- İlk yüklemeden sonra herhangi bir özelliğin internet istemesi.
- WhatsApp'tan geçen GIF'in çözülememesi.
- "Kripto"nun yalnızca karıştırılmış bir alfabe olması.
- Kodun sunucuya veri göndermesi.

## Kısıtlar

- Kamera (`getUserMedia`) yalnızca HTTPS veya localhost üzerinde çalışır. Barındırma HTTPS olmalı (GitHub Pages).
- Tarayıcı kamerası saniyede yaklaşık 30 kare alır. Kamerayla okumada pratik üst hız dakikada 15–20 kelimedir.
- Bağımlılıklar hafif ve izinli lisanslı (MIT/ISC/BSD) olmalıdır. Hepsi pakete dahil edilir, CDN kullanılmaz.

## Değerlendirilen yaklaşımlar (paylaşım formatı)

| Yaklaşım | Artısı | Eksisi | Karar |
|---|---|---|---|
| MP4 video (ışık + bip sesi) | Zamanlama sıkıştırmadan sağlam çıkar | Kullanıcı pratik bulmadı | Elendi |
| Sadece PNG mors kartı | En dayanıklı | Paylaşılan şey yanıp sönmez | Elendi |
| **Çift katmanlı GIF + kopyala-yapıştır metin** | GIF hem yanıp söner hem de her karede sağlam bir veri şeridi taşır. Metin her yerde bozulmadan gider. | İki format bakımı gerekir | **Seçildi (kullanıcı)** |

## Kararlaştırılan tasarım

### 1. Mors alfabesi
- Özgün iOS uygulamasının alfabe tablosunun birebir aynısı kullanılır: A–Z, 0–9 ve oradaki noktalama işaretleri.
- **Düz modda** Türkçe karakterler iOS'taki gibi ASCII karşılıklarına çevrilir (Ç→C, Ş→S…). Tabloda olmayan karakterler atlanır ve arayüz bunu kullanıcıya gösterir.
- **Kripto modda** metin UTF-8 bayt olarak şifrelendiği için Türkçe karakterler ve emoji dahil her şey korunur.
- Zamanlama standarttır: dit 1 birim, dah 3, harf içi boşluk 1, harfler arası 3, kelimeler arası 7. Birim süresi 1200/WPM ms'dir.

### 2. Gönderme (ekran ışığı)
- Ekran tam ekran beyaz/siyah arasında yanıp söner.
- Hız ayarı 5–20 WPM arasındadır. Varsayılan 10 WPM (kamerayla okunabilirlik için).
- İsteğe bağlı bip sesi çalar (Web Audio).
- Gönderim sürerken ekranın kapanmaması için Wake Lock kullanılır, desteklenen yerde.
- Önce bir "hazırlan" ön sinyali gider: 1 saniye açık, ardından 7 birim kapalı. Bu sinyal alıcının eşiği ayarlamasına yardım eder.

### 3. Okuma (kamera + ışık takibi)
- Arka kamera açılır ve kareler küçültülmüş bir ızgarada (≈80×60) parlaklık olarak incelenir.
- **Işık takibi** özgün iOS uygulamasının ışık takip mantığının JS uyarlamasıdır:
  - Uyarlanabilir parlaklık eşiği kullanılır.
  - Bağlı parlak bölgeler bulunur.
  - Kareler arasında en yakın eşleşmeyle kimlik korunur.
  - En fazla 4 kaynak izlenir.
- Ekranda takip edilen kaynağın etrafında bir çerçeve çizilir. Birden fazla kaynak varsa en güçlü ve en tutarlı yanıp sönen kaynak otomatik seçilir. Kullanıcı başka bir kaynağa dokunarak seçimi değiştirebilir.
- Seçilen kaynağın parlaklığı, özgün iOS uygulamasının çözücü mantığının JS uyarlamasına gider. Bu uyarlama şunları içerir:
  - EMA filtresi
  - Kayan pencerede ortalama + standart sapmaya dayalı histerezisli eşik
  - Kısa titreşimleri eleyen debounce
  - Özgün uygulamadaki hız tahmini mantığıyla otomatik WPM tahmini
- Çıktı olarak çözülen metin canlı akar. Yanında anlık parlaklık göstergesi ve tahmini WPM görünür.
- Çözülen metin kripto önekiyle başlıyorsa uygulama şifre ister (bkz. 5).
- Kamera aynı zamanda başka bir ekranda oynayan **GIF'in yanıp sönen kısmını** da okuyabilir.

### 4. Paylaşma
**4a. Çift katmanlı GIF**
- **Üst katman (ışık):** Büyük bir daire ya da kare, mesaja göre yanıp söner. Kare süreleri birim süresinin katlarıdır. GIF sonsuz döngüde oynar.
- **Alt katman (veri şeridi):** Her karede aynı görünen, yüksek kontrastlı (siyah zemin, beyaz çubuk) mors şerididir. Dit kısa çubuk, dah uzun çubuk olarak çizilir. Boşluklar standart oranlardadır. Uzun mesajlar birden çok satıra bölünür. Şeridin başında ve sonunda bulunmayı kolaylaştıran belirgin işaretler yer alır.
- Şerit, çözücünün ölçeği bilmesine gerek kalmadan okunabilecek şekilde tasarlanır. Çubuk uzunlukları birbirine oranla sınıflandırılır. Bu sayede yeniden boyutlandırma ve JPEG/video sıkıştırmasına dayanır.
- **Çözme:** Kullanıcı GIF'i, ekran görüntüsünü ya da herhangi bir resmi uygulamaya yükler. Uygulama ilk kareyi tuvale çizer, şeridi bulur ve okur. Videoya dönüşmüş bir GIF'in ekran görüntüsü de aynı şekilde çalışır.
- **Dışa aktarma:** Web Share API ile paylaşılır, desteklenmeyen yerde indirilir.

**4b. Kopyala-yapıştır mors metni**
- Biçim standart metindir: `.` ve `-`, harfler arasında boşluk, kelimeler arasında ` / `. Bu sayede başka mors araçlarıyla da uyumludur.
- "Yapıştır" alanı bu metni çözer ya da ekran ışığı olarak oynatır.

### 5. Kripto mors
- Kullanıcı bir **şifre** girer. Şifrenin karşı tarafa nasıl iletileceği kullanıcıya kalır.
- Anahtar türetme PBKDF2-SHA256 ile yapılır (rastgele 16 bayt salt, ≥200.000 iterasyon). Şifreleme AES-256-GCM ile yapılır (rastgele 12 bayt IV). Hepsi tarayıcıdaki Web Crypto ile, internetsiz çalışır.
- Paket şu parçalardan oluşur: `sürüm(1 bayt) | salt(8) | iv(12) | şifreli metin + etiket(16) | CRC-16(2)`. Paket Base32 (A–Z, 2–7) ile metne çevrilir. Bu karakterlerin hepsi mors alfabesinde bulunduğu için ışık, GIF şeridi ve mors metni aynı hattan geçer.
- Mors akışı, düz metinde pratikte görünmeyecek ayırt edici bir önekle başlar. Uygulama bu öneki görünce mesajı kripto olarak tanır.
- **Hata ayrımı:** CRC uymuyorsa kullanıcıya "iletim hatası, tekrar okut" denir. CRC uyup GCM doğrulaması başarısız olursa "şifre yanlış" denir. Uygulama asla bozuk metin göstermez.
- Ek yük yaklaşık 39 bayt (≈63 Base32 karakteri) tutar. Bu yük GIF şeridinde ve metinde sorun yaratmaz.
- **Canlı ışıkla kripto** "en iyi çaba" düzeyindedir. Tek bir harf yanlış okunursa mesaj açılmaz ve gönderim dakikalar sürebilir. Arayüz tahmini süreyi gösterir ve kripto için GIF ya da metin yolunu önerir. Hata düzeltme ilk sürümde yoktur.

### 6. Platform ve proje
- Kod **ayrı ve herkese açık yeni bir GitHub deposunda** yer alır (kullanıcı kararı). iOS deposu gizli kalır.
- Depo adı `morse-light-web` olur. Bu tasarım belgesi de o depoya taşınır.
- Yeni depoya iOS kodu, varlıklar ya da gizli bilgiler kopyalanmaz. Yalnızca mantık (alfabe tablosu, çözücü ve takip algoritmaları) JS'e yeniden yazılır.
- GitHub Pages yayını, GitHub Actions ile her `main` push'unda yapılır.
- Teknoloji: Vite + TypeScript, UI çatısı yok. PWA için service worker ve manifest kullanılır.
- Arayüz dili Türkçe + İngilizce, varsayılan tarayıcı diline göre seçilir.
- Barındırma GitHub Pages, lisans MIT.

## Benim kararlarım (kullanıcı düzeltebilir)
- Depo/klasör adı `morse-light-web`, Vite + TypeScript tercihi, çatısız arayüz.
- TR + EN arayüz, MIT lisans, GitHub Pages.
- Varsayılan 10 WPM, ön sinyal, kripto parametreleri, mors metin biçimi.
- Birden fazla ışık kaynağı varsa otomatik seçim + dokunarak değiştirme.
- Kripto paketine CRC eklenmesi, salt'ın 8 bayta indirilmesi, canlı ışıkla kriptonun "en iyi çaba" sayılması.
- Web uygulaması kendi başına çalışır. iOS uygulamasının bu formatları okuması ilk sürümde hedef değildir. Yine de GIF şeridi ve kripto paketi, ileride iOS'un da okuyabilmesi için sürüm numarasıyla `FORMATS.md` içinde örnek test vektörleriyle belgelenir.

## Uygulayıcıya bırakılanlar
- Şerit geometrisinin tam ölçüleri (birim piksel, satır yüksekliği, işaret şekli) ve şerit bulma algoritması. Ölçüt: WhatsApp'tan geçmiş GIF'in ekran görüntüsünden çözülebilmesi.
- GIF kodlayıcı kütüphanesi (ör. `gifenc`) ve PWA eklentisi seçimi.
- Takip ve çözücü sabitlerinin tarayıcıda yeniden ayarlanması.
- Arayüz düzeni ve görsel stil. iOS uygulamasının koyu temasından esinlenilebilir.
- Test stratejisi. Mors, kripto ve şerit kodlama/çözme için birim testi; GIF → yeniden sıkıştırma → çözme için gidiş-dönüş testi beklenir.
