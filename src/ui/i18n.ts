export const tr = {
  'app.title': 'Morse Light',
  'app.tagline': 'Işıkla mors gönder',
  'lang.switch': 'Dil',
  'tab.send': 'Gönder',
  'tab.receive': 'Al',
  'tab.decode': 'Çöz',
  'tab.list': 'Bölümler',
  'send.textLabel': 'Mesaj',
  'send.textPlaceholder': 'Göndermek istediğin mesajı yaz',
  'send.modePlain': 'Düz',
  'send.modeCrypto': 'Kripto',
  'send.modeLabel': 'Mesaj türü',
  'send.passwordLabel': 'Şifre',
  'send.passwordRequired': 'Kripto için bir şifre gir.',
  'send.showPassword': 'Şifreyi göster',
  'send.hidePassword': 'Şifreyi gizle',
  'send.wpm': 'Hız: {wpm} WPM',
  'send.wpmLabel': 'Hız (WPM)',
  'send.beep': 'Bip sesi',
  'send.preview': 'Mors önizleme',
  'send.previewEmpty': 'Mors burada görünecek.',
  'send.duration': 'Tahmini süre: ~{s} sn',
  'send.lightBtn': 'Işıkla gönder',
  'send.gifBtn': 'GIF oluştur',
  'send.gifShare': 'GIF paylaş',
  'send.gifDownload': 'GIF indir',
  'send.gifReady': 'GIF hazır. Paylaş ya da indir.',
  'send.shareFailed': 'Paylaşılamadı; GIF indirildi.',
  'send.copyBtn': 'Mors metnini kopyala',
  'send.empty': 'Bir mesaj yaz.',
  'send.unsupported': 'Bu karakterler gönderilemez: {chars}',
  'send.tooLong': 'Mesaj çok uzun (en fazla {max} karakter).',
  'send.tooLongCrypto': 'Mesaj çok uzun (en fazla {max} karakter; emojiler daha fazla yer kaplar).',
  'send.dropped': 'Bu karakterler atlanacak: {chars}',
  'send.cryptoLightHint': 'Kripto için GIF veya metin önerilir.',
  'send.encrypting': 'Şifreleniyor…',
  'send.building': 'GIF hazırlanıyor…',
  'send.copied': 'Kopyalandı',
  'send.copyFailed': 'Kopyalanamadı.',
  'send.failed': 'Bir sorun oldu. Tekrar dene.',
  'send.overlayLabel': 'Işık gönderiliyor. Durdurmak için dokun.',
  'send.overlayHint': 'Durdurmak için dokun',
  'decode.pickBtn': 'Resim/GIF seç',
  'decode.dropHint': 'Bir resim, GIF veya video bırak ya da yapıştır.',
  'decode.dropLabel': 'Resim bırakma alanı',
  'decode.previewAlt': 'Yüklenen resim önizlemesi',
  'decode.reading': 'Okunuyor…',
  'decode.loadError': 'Dosya okunamadı. Başka bir resim dene.',
  'decode.noStrip': 'Resimde mors şeridi bulunamadı. Şeridin görünür olduğu bir ekran görüntüsü dene.',
  'decode.textLabel': 'Mors metni yapıştır',
  'decode.textPlaceholder': '.- -... -.-.',
  'decode.decodeBtn': 'Mors metnini çöz',
  'decode.notMorse': 'Bu metin mors gibi görünmüyor.',
  'decode.resultTitle': 'Sonuç',
  'decode.resultEmpty': '(boş mesaj)',
  'decode.morseLabel': 'Mors',
  'decode.copyText': 'Metni kopyala',
  'decode.copied': 'Kopyalandı',
  'decode.copyFailed': 'Kopyalanamadı.',
  'decode.playLight': 'Işık olarak oynat',
  'decode.wrongPassword': 'Şifre yanlış.',
  'decode.transmissionError': 'İletim hatası. Mesaj bozuk, tekrar gönderilmesini iste.',
  'decode.tryAgain': 'Tekrar dene',
  'decode.cancelled': 'Şifre girilmedi. Şifreli mesaj çözülmedi.',
  'receive.start': 'Kamerayı başlat',
  'receive.stop': 'Durdur',
  'receive.auto': 'Otomatik',
  'receive.reset': 'Sıfırla',
  'receive.copy': 'Kopyala',
  'receive.copied': 'Kopyalandı',
  'receive.hint': 'Kamerayı yanıp sönen ışığa çevir. Birden çok ışık varsa dokunarak seç.',
  'receive.videoLabel': 'Kamera görüntüsü. Bir ışığı seçmek için dokun.',
  'receive.waiting': 'Işık bekleniyor…',
  'receive.textLabel': 'Çözülen metin',
  'receive.morseLabel': 'Mors',
  'receive.wpm': 'Hız: {wpm} WPM',
  'receive.wpmNone': 'Hız: –',
  'receive.level': 'Parlaklık',
  'receive.sourceChanged': 'Işık kaynağı değişti, çözme sıfırlandı.',
  'receive.cryptoFound': 'Şifreli mesaj alındı.',
  'receive.decrypt': 'Şifreyi çöz',
  'receive.resultTitle': 'Çözülen mesaj',
  'receive.passwordTitle': 'Şifre gerekli',
  'receive.passwordLabel': 'Şifre',
  'receive.passwordOk': 'Çöz',
  'receive.cancel': 'Vazgeç',
  'receive.wrongPassword': 'Şifre yanlış. Tekrar dene.',
  'receive.transmissionError': 'İletim hatası. Mesajı tekrar okut.',
  'receive.starting': 'Kamera açılıyor…',
  'camera.insecure': 'Kamera yalnızca güvenli (https) bağlantıda çalışır.',
  'camera.denied': 'Kamera izni verilmedi. Tarayıcı ayarlarından izin ver.',
  'camera.nocamera': 'Kamera bulunamadı.',
  'camera.unknown': 'Kamera açılamadı.',
  'camera.ended': 'Kamera bağlantısı kesildi.',
  'update.available': 'Yeni sürüm hazır.',
  'update.reload': 'Yenile',
  'update.later': 'Sonra',
} as const;

export type MessageKey = keyof typeof tr;

export const en: Record<MessageKey, string> = {
  'app.title': 'Morse Light',
  'app.tagline': 'Send Morse by light',
  'lang.switch': 'Language',
  'tab.send': 'Send',
  'tab.receive': 'Receive',
  'tab.decode': 'Decode',
  'tab.list': 'Sections',
  'send.textLabel': 'Message',
  'send.textPlaceholder': 'Type the message you want to send',
  'send.modePlain': 'Plain',
  'send.modeCrypto': 'Crypto',
  'send.modeLabel': 'Message type',
  'send.passwordLabel': 'Password',
  'send.passwordRequired': 'Enter a password for crypto mode.',
  'send.showPassword': 'Show password',
  'send.hidePassword': 'Hide password',
  'send.wpm': 'Speed: {wpm} WPM',
  'send.wpmLabel': 'Speed (WPM)',
  'send.beep': 'Beep sound',
  'send.preview': 'Morse preview',
  'send.previewEmpty': 'Morse will appear here.',
  'send.duration': 'Estimated time: ~{s} s',
  'send.lightBtn': 'Send by light',
  'send.gifBtn': 'Create GIF',
  'send.gifShare': 'Share GIF',
  'send.gifDownload': 'Download GIF',
  'send.gifReady': 'GIF ready. Share or download it.',
  'send.shareFailed': 'Could not share; the GIF was downloaded instead.',
  'send.copyBtn': 'Copy Morse text',
  'send.empty': 'Type a message.',
  'send.unsupported': 'These characters cannot be sent: {chars}',
  'send.tooLong': 'Message is too long (max {max} characters).',
  'send.tooLongCrypto': 'Message is too long (max {max} characters; emoji take up more room).',
  'send.dropped': 'These characters will be skipped: {chars}',
  'send.cryptoLightHint': 'A GIF or text is recommended for crypto.',
  'send.encrypting': 'Encrypting…',
  'send.building': 'Building GIF…',
  'send.copied': 'Copied',
  'send.copyFailed': 'Could not copy.',
  'send.failed': 'Something went wrong. Try again.',
  'send.overlayLabel': 'Sending light. Tap to stop.',
  'send.overlayHint': 'Tap to stop',
  'decode.pickBtn': 'Choose image/GIF',
  'decode.dropHint': 'Drop or paste an image, GIF or video.',
  'decode.dropLabel': 'Image drop area',
  'decode.previewAlt': 'Preview of the loaded image',
  'decode.reading': 'Reading…',
  'decode.loadError': 'Could not read the file. Try another image.',
  'decode.noStrip': 'No Morse strip found in the image. Try a screenshot where the strip is visible.',
  'decode.textLabel': 'Paste Morse text',
  'decode.textPlaceholder': '.- -... -.-.',
  'decode.decodeBtn': 'Decode Morse text',
  'decode.notMorse': 'This text does not look like Morse.',
  'decode.resultTitle': 'Result',
  'decode.resultEmpty': '(empty message)',
  'decode.morseLabel': 'Morse',
  'decode.copyText': 'Copy text',
  'decode.copied': 'Copied',
  'decode.copyFailed': 'Could not copy.',
  'decode.playLight': 'Play as light',
  'decode.wrongPassword': 'Wrong password.',
  'decode.transmissionError': 'Transmission error. The message is corrupt; ask for it to be sent again.',
  'decode.tryAgain': 'Try again',
  'decode.cancelled': 'No password entered. The encrypted message was not decoded.',
  'receive.start': 'Start camera',
  'receive.stop': 'Stop',
  'receive.auto': 'Auto',
  'receive.reset': 'Reset',
  'receive.copy': 'Copy',
  'receive.copied': 'Copied',
  'receive.hint': 'Point the camera at the blinking light. Tap a light to choose it when there are several.',
  'receive.videoLabel': 'Camera view. Tap to choose a light.',
  'receive.waiting': 'Waiting for a light…',
  'receive.textLabel': 'Decoded text',
  'receive.morseLabel': 'Morse',
  'receive.wpm': 'Speed: {wpm} WPM',
  'receive.wpmNone': 'Speed: –',
  'receive.level': 'Brightness',
  'receive.sourceChanged': 'Light source changed, decoding was reset.',
  'receive.cryptoFound': 'Encrypted message received.',
  'receive.decrypt': 'Decrypt',
  'receive.resultTitle': 'Decrypted message',
  'receive.passwordTitle': 'Password required',
  'receive.passwordLabel': 'Password',
  'receive.passwordOk': 'Decrypt',
  'receive.cancel': 'Cancel',
  'receive.wrongPassword': 'Wrong password. Try again.',
  'receive.transmissionError': 'Transmission error. Scan the message again.',
  'receive.starting': 'Opening camera…',
  'camera.insecure': 'The camera only works on a secure (https) connection.',
  'camera.denied': 'Camera permission was denied. Allow it in your browser settings.',
  'camera.nocamera': 'No camera found.',
  'camera.unknown': 'Could not open the camera.',
  'camera.ended': 'The camera was disconnected.',
  'update.available': 'New version available.',
  'update.reload': 'Reload',
  'update.later': 'Later',
};

export type Lang = 'tr' | 'en';

const dicts: Record<Lang, Record<MessageKey, string>> = { tr, en };

const STORAGE_KEY = 'morse-light.lang';

/** localStorage can be missing or throw (private mode, blocked storage, node). */
function storage(): Storage | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

function initialLang(): Lang {
  try {
    const saved = storage()?.getItem(STORAGE_KEY);
    if (saved === 'tr' || saved === 'en') return saved;
  } catch {
    // ignore: fall back to the browser language
  }
  const nav = typeof navigator !== 'undefined' ? navigator.language : '';
  return nav.toLowerCase().startsWith('tr') ? 'tr' : 'en';
}

let current: Lang = initialLang();
const listeners = new Set<() => void>();

export function getLang(): Lang {
  return current;
}

/** Switches the language; `persist` remembers the user's choice for the next visit. */
export function setLang(l: Lang, persist = false): void {
  current = l;
  if (persist) {
    try {
      storage()?.setItem(STORAGE_KEY, l);
    } catch {
      // storage unavailable: the choice lasts for this visit only
    }
  }
  if (typeof document !== 'undefined') document.documentElement.lang = l;
  listeners.forEach((fn) => fn());
}

/** Subscribe to language changes; returns an unsubscribe function. */
export function onLangChange(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function t(key: MessageKey, vars?: Record<string, string | number>): string {
  const s = dicts[current][key];
  if (!vars) return s;
  return s.replace(/\{(\w+)\}/g, (m, name: string) => (name in vars ? String(vars[name]) : m));
}
