# Web Mors Feneri — Uygulama Planı

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Hedef:** Kamerayla ışık takip edip mors çözen, ekran ışığıyla mors gönderen, çift katmanlı GIF ve mors metniyle paylaşan, şifreli (kripto) mors destekli, internetsiz çalışan açık kaynak bir PWA.

**Mimari:** Saf TypeScript çekirdek modüller (mors, kripto, şerit, GIF, çözücü, takipçi) DOM'a bağımlı değildir ve Vitest ile Node'da test edilir. İnce bir arayüz katmanı (çatısız, üç sekme) bu modülleri kamera, tuval ve Web Share ile bağlar. vite-plugin-pwa tüm dosyaları önbelleğe alır.

**Teknoloji:** Vite, TypeScript (strict), Vitest, `gifenc` (GIF yazma), `gifuct-js` (yalnızca testte GIF okuma), `vite-plugin-pwa`, Web Crypto, getUserMedia, Web Audio, Wake Lock, Web Share.

**Spec:** `docs/specs/2026-11-30-web-mors-design.md`

**Referans (salt okunur, kopyalanmaz):** özgün iOS uygulamasının alfabe, çözücü, hız tahmini ve ışık takip mantığı. Mantık okunup TS'e yeniden yazılır; dosya, varlık, isim veya yorum kopyalanmaz. iOS uygulamasında hiçbir şey değiştirilmez.

## Genel Kısıtlar

- Depo adı `morse-light-web`, herkese açık, lisans MIT.
- İlk yüklemeden sonra hiçbir özellik ağ istemez; kodda `fetch`/CDN/analitik yok.
- Bağımlılıklar yalnızca MIT/ISC/BSD lisanslı.
- Arayüz dili TR + EN, varsayılan `navigator.language` ile; kullanıcıya görünen her metin `src/ui/i18n.ts` sözlüğünden gelir.
- Zamanlama: birim = `1200 / WPM` ms; dit 1, dah 3, eleman arası 1, harf arası 3, kelime arası 7 birim. WPM aralığı 5–20, varsayılan 10.
- Ön sinyal: 1000 ms açık, ardından 7 birim kapalı.
- Kripto: PBKDF2-SHA256 200000 iterasyon, salt 8 bayt, AES-256-GCM, IV 12 bayt, etiket 16 bayt, CRC-16/CCITT-FALSE 2 bayt, sürüm baytı `0x01`, Base32 RFC 4648 (A–Z2–7, dolgusuz), metin öneki `ZZKX`.
- Düz modda Türkçe harfler katlanır: Ç→C, Ğ→G, İ/ı→I, Ö→O, Ş→S, Ü→U; tabloda olmayanlar atlanır ve kullanıcıya bildirilir.
- Mesaj uzunluk sınırı: düz 300 karakter, kripto 200 karakter.
- Kanonik mors metin biçimi: `.` ve `-`, harfler arası tek boşluk, kelimeler arası ` / `.

## İnceleme Odağı

1. Düz modda yalnızca desteklenmeyen karakterlerden (ör. sadece emoji) oluşan mesaj → gönder/GIF düğmeleri devre dışı, "desteklenmeyen karakter" uyarısı; boş GIF üretilmez. (Görev 2 + 9)
2. Kamera izni reddedildi / kamera yok / HTTPS değil → Al sekmesinde açık hata mesajı; diğer sekmeler çalışmaya devam eder. (Görev 10)
3. Şerit içermeyen resim (rastgele fotoğraf, düz renk) → `readStrip` `null` döner, arayüz "şerit bulunamadı" der, çökme olmaz. (Görev 4)
4. Başka uygulamalardan yapıştırılan mors: `·•∙` noktalar, `–—−_` tireler, `|` kelime ayracı, satır sonları, fazla boşluk → doğru çözülür. (Görev 2)
5. Sınıra yakın uzun mesaj → şerit çok satıra bölünür ve geri okunur; sınır aşılırsa arayüz engeller. (Görev 4 + 9)

---

### Task 1: (Görev 1) Proje iskeleti

**Dosyalar:**
- Oluştur: `package.json`, `tsconfig.json`, `vite.config.ts`, `vitest.config.ts`, `index.html`, `src/main.ts`, `LICENSE` (MIT, 2026, sahibi git kullanıcı adı), `.gitignore`
- Mevcut: `docs/specs/…`, `docs/plans/…` (commit edilir)
- Test: `tests/smoke.test.ts`

**Arayüzler:**
- Üretir: `npm test` (vitest run), `npm run build` (tsc --noEmit && vite build), `npm run dev`.

- [ ] **Adım 1:** `git init -b main`, `npm init -y`; devDependencies: `vite typescript vitest vite-plugin-pwa gifuct-js`; dependencies: `gifenc`. `vite.config.ts` içinde `base: '/morse-light-web/'`. `tsconfig` strict, `"lib": ["ES2022","DOM"]`. Vitest ortamı `node`.
- [ ] **Adım 2:** `tests/smoke.test.ts`: `expect(1+1).toBe(2)` ve `globalThis.crypto.subtle` tanımlı.
- [ ] **Adım 3:** `npm test` → PASS; `npm run build` → hatasız.
- [ ] **Adım 4:** Commit: `chore: scaffold vite + ts + vitest project`

### Task 2: (Görev 2) Mors çekirdeği (alfabe, metin biçimi, zamanlama)

**Dosyalar:**
- Oluştur: `src/morse/alphabet.ts`, `src/morse/morse-text.ts`, `src/morse/timing.ts`
- Test: `tests/morse.test.ts`

**Arayüzler:**
- Üretir:
  - `ALPHABET: Readonly<Record<string, string>>` — karakter → `".-"` (A–Z, 0–9 ve iOS tablosundaki noktalama: `. , ? ' ! / ( ) & : ; = + - _ " @`)
  - `normalizeText(text: string): { text: string; dropped: string[] }` — büyük harf, Türkçe katlama, desteklenmeyenler `dropped`'a (tekil, grafem bazında), ardışık boşluk teke, kırpılmış.
  - `textToMorse(text: string): string`
  - `morseToText(morse: string): string` — bilinmeyen kod `#`.
  - `parseMorseInput(raw: string): string` — Unicode varyantlarını kanonik biçime çevirir.
  - `type Segment = { on: boolean; units: number }`
  - `unitMs(wpm: number): number`
  - `morseToSegments(morse: string): Segment[]` — aynı durumları birleştirir, sona 7 birim kapalı ekler.

- [ ] **Adım 1: Başarısız testleri yaz**

```ts
expect(textToMorse('SOS')).toBe('... --- ...');
expect(textToMorse('Çağrı şu')).toBe('-.-. .- --. .-. .. / ... ..-');
expect(normalizeText('hi 😀').dropped).toEqual(['😀']);
expect(normalizeText('😀').text).toBe('');
expect(morseToText('.... .. / -- --- .-. ...')).toBe('HI MORS');
expect(morseToText('........')).toBe('#');
expect(parseMorseInput('·– –··· | ···\n')).toBe('.- -... / ...');
expect(parseMorseInput('  .-   -...  /  ... ')).toBe('.- -... / ...');
expect(unitMs(10)).toBe(120);
expect(morseToSegments('. -')).toEqual([
  {on:true,units:1},{on:false,units:3},{on:true,units:3},{on:false,units:7}]);
expect(morseToSegments('.. / .')).toEqual([
  {on:true,units:1},{on:false,units:1},{on:true,units:1},{on:false,units:7},
  {on:true,units:1},{on:false,units:7}]);
```

- [ ] **Adım 2:** `npx vitest run tests/morse.test.ts` → FAIL.
- [ ] **Adım 3:** Uygula.
- [ ] **Adım 4:** → PASS.
- [ ] **Adım 5:** Commit: `feat(morse): alphabet, text format and timing`

### Task 3: (Görev 3) Kripto paket ve mesaj sınıflandırma

**Dosyalar:**
- Oluştur: `src/crypto/base32.ts`, `src/crypto/crc16.ts`, `src/crypto/packet.ts`, `src/message.ts`
- Test: `tests/crypto.test.ts`

**Arayüzler:**
- Tüketir: `textToMorse`, `morseToText` (Görev 2).
- Üretir:
  - `base32Encode(bytes: Uint8Array): string`, `base32Decode(s: string): Uint8Array | null`
  - `crc16(bytes: Uint8Array): number` (CCITT-FALSE: poly 0x1021, init 0xFFFF)
  - `CRYPTO_PREFIX = 'ZZKX'`
  - `encryptToText(plain: string, password: string): Promise<string>` — `ZZKX` + Base32(`0x01|salt|iv|ciphertext+tag|crc16 (big-endian)`); CRC kendinden önceki tüm baytlar üzerinden.
  - `isCryptoText(text: string): boolean`
  - `type DecryptResult = { ok: true; text: string } | { ok: false; error: 'transmission' | 'password' }`
  - `decryptFromText(text: string, password: string): Promise<DecryptResult>` — Base32 bozuk, sürüm ≠ 1, kısa uzunluk veya CRC uyumsuz → `transmission`; GCM hatası → `password`.
  - `type Message = { kind: 'plain'; text: string } | { kind: 'crypto'; cipherText: string }`
  - `classifyMorse(morse: string): Message`

- [ ] **Adım 1: Başarısız testleri yaz**

```ts
expect(base32Encode(new TextEncoder().encode('foobar'))).toBe('MZXW6YTBOI');
expect(base32Decode('MZXW6YTBOI')).toEqual(new TextEncoder().encode('foobar'));
expect(crc16(new TextEncoder().encode('123456789'))).toBe(0x29B1);
const ct = await encryptToText('Merhaba dünya 🔦', 'kedi');
expect(ct.startsWith('ZZKX')).toBe(true);
expect(/^[A-Z2-7]+$/.test(ct)).toBe(true);
expect(await decryptFromText(ct, 'kedi')).toEqual({ ok: true, text: 'Merhaba dünya 🔦' });
expect(await decryptFromText(ct, 'kopek')).toEqual({ ok: false, error: 'password' });
const flipped = ct.slice(0, 20) + (ct[20] === 'A' ? 'B' : 'A') + ct.slice(21);
expect(await decryptFromText(flipped, 'kedi')).toEqual({ ok: false, error: 'transmission' });
expect(await decryptFromText(ct.slice(0, -3), 'kedi')).toEqual({ ok: false, error: 'transmission' });
expect(classifyMorse(textToMorse(ct))).toEqual({ kind: 'crypto', cipherText: ct });
expect(classifyMorse(textToMorse('SELAM'))).toEqual({ kind: 'plain', text: 'SELAM' });
```

- [ ] **Adım 2:** → FAIL.
- [ ] **Adım 3:** Uygula (`crypto.subtle.importKey('raw', …, 'PBKDF2')` → `deriveKey`).
- [ ] **Adım 4:** → PASS.
- [ ] **Adım 5:** Commit: `feat(crypto): password-encrypted morse packets with crc`

### Task 4: (Görev 4) Veri şeridi — çizme ve okuma

**Dosyalar:**
- Oluştur: `src/strip/bitmap.ts`, `src/strip/render.ts`, `src/strip/read.ts`
- Test: `tests/strip.test.ts`, `tests/helpers/image-ops.ts` (yalnızca test: `scale(bmp, f)`, `boxBlur(bmp, r)`, `addNoise(bmp, amp, seed)`, `embed(bmp, outW, outH, x, y)` gri zemine yerleştirme, `randomNoiseBitmap(w, h, seed)`, `solidBitmap(w, h, v)`)

**Arayüzler:**
- Tüketir: `parseMorseInput` (Görev 2).
- Üretir:
  - `type Bitmap = { width: number; height: number; data: Uint8ClampedArray }` (RGBA)
  - `renderStrip(morse: string, opts: { width: number; unit?: number }): Bitmap` (varsayılan `unit` 4 px)
  - `readStrip(img: Bitmap): string | null`

**Geometri (u cinsinden):** siyah zemin, beyaz işaretler. Kenar boşluğu sol/sağ 2, üst/alt 4. Her satır: başlangıç bloğu 5×4 (genişlik×yükseklik), sonra boşluk 2 (satır kelime sınırında başlıyorsa 7), sonra elemanlar: dit 1×4, dah 3×4, eleman arası 1, harf arası 3, kelime arası 7. Satır yüksekliği 4, satırlar arası 4. Satırlar yalnızca harf sınırında bölünür.

**Okuma algoritması:**
1. Gri tona çevir, Otsu eşiğiyle ikili yap.
2. Parlak bağlı bileşenler; en/boy oranı 1.25 ± 0.35 olup sağında 1–8 blok genişliği mesafede başka parlak bileşen bulunanlar "başlangıç bloğu".
3. Yükseklikleri ±%30 içinde ve sol kenarları hizalı (±1 blok genişliği) blokların en büyük kümesi; yukarıdan aşağı sırala.
4. Her satırda `u = blokGenişliği / 5`; bloğun orta %50'lik yükseklik bandında sütun başına çoğunluk oyuyla tek satır oku; koşu uzunluklarını u'ya böl: parlak < 2 → `.`, ≥ 2 → `-`; karanlık < 2 → eleman arası, < 5 → harf arası, ≥ 5 → kelime arası, > 12 veya kenar → satır sonu. Bloktan sonraki ilk boşluk ≥ 5 ise satır kelime arasıyla başlar.
5. Satırları birleştir, `parseMorseInput` ile kanonikleştir. Boşsa `null`.

- [ ] **Adım 1: Başarısız testleri yaz**

```ts
const m = textToMorse('HELLO WORLD 123');
const bmp = renderStrip(m, { width: 480 });
expect(readStrip(bmp)).toBe(m);
expect(readStrip(scale(bmp, 0.6))).toBe(m);
expect(readStrip(addNoise(boxBlur(scale(bmp, 0.75), 1), 25, 1))).toBe(m);
expect(readStrip(embed(bmp, 700, 1200, 90, 600))).toBe(m);
const long = textToMorse('ZZKX' + 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'.repeat(12)); // ~390 karakterlik kripto benzeri
expect(renderStrip(long, { width: 480 }).height).toBeGreaterThan(60);
expect(readStrip(scale(renderStrip(long, { width: 480 }), 0.8))).toBe(long);
expect(readStrip(randomNoiseBitmap(400, 300, 7))).toBeNull();
expect(readStrip(solidBitmap(400, 300, 255))).toBeNull();
```

- [ ] **Adım 2:** → FAIL.
- [ ] **Adım 3:** Uygula.
- [ ] **Adım 4:** → PASS.
- [ ] **Adım 5:** Commit: `feat(strip): render and read compression-tolerant morse strip`

### Task 5: (Görev 5) Çift katmanlı GIF dışa aktarma

**Dosyalar:**
- Oluştur: `src/gif/export.ts`
- Test: `tests/gif.test.ts`

**Arayüzler:**
- Tüketir: `morseToSegments`, `unitMs` (Görev 2); `renderStrip`, `readStrip`, `Bitmap` (Görev 4).
- Üretir: `buildMorseGif(morse: string, opts: { wpm: number; width?: number }): Uint8Array` — genişlik varsayılan 480; üstte 480×320 ışık alanı (siyah zemin, ortada yarıçapı 110 px daire; açık `#FFF6D5`, kapalı `#222222`), altında her karede aynı şerit. Her `Segment` bir kare, gecikme = `units × unitMs(wpm)`. Sonsuz döngü. 4 renkli palet.

- [ ] **Adım 1: Başarısız test yaz** (`gifuct-js` ile; `frameToBitmap` test yardımcısı)

```ts
const m = textToMorse('SOS');
const gif = buildMorseGif(m, { wpm: 10 });
const frames = decompressFrames(parseGIF(gif.buffer), true);
expect(frames.length).toBe(morseToSegments(m).length);
expect(frames[0].delay).toBe(120);
expect(readStrip(frameToBitmap(frames[0], 480))).toBe(m);
expect(readStrip(frameToBitmap(frames.at(-1)!, 480))).toBe(m);
```

- [ ] **Adım 2:** → FAIL.
- [ ] **Adım 3:** Uygula.
- [ ] **Adım 4:** → PASS.
- [ ] **Adım 5:** Commit: `feat(gif): dual-layer blinking gif with data strip`

### Task 6: (Görev 6) Işık sinyali çözücü + WPM tahmincisi

**Dosyalar:**
- Oluştur: `src/decode/wpm.ts`, `src/decode/signal-decoder.ts`
- Test: `tests/decoder.test.ts`, `tests/helpers/synth.ts` (`synthBrightness(morse, wpm, fps, { noise, seed, low, high }): { v: number; t: number }[]` — 2 s karanlık + ön sinyal + mesaj + 2 s karanlık; `seededNoise`)

**Arayüzler:**
- Tüketir: `morseToText` (Görev 2).
- Üretir:
  - `class WpmEstimator { addOn(ms: number): void; addOff(ms: number): void; unitMs(): number; wpm(): number; reset(): void }` — özgün iOS uygulamasının hız tahmini mantığı.
  - `type DecoderEvent = { type: 'level'; value: number } | { type: 'on' } | { type: 'off' } | { type: 'char'; code: string; char: string } | { type: 'word' } | { type: 'wpm'; value: number }`
  - `class SignalDecoder { push(brightness: number, tMs: number): DecoderEvent[]; text(): string; morse(): string; reset(): void }` — EMA α 0.45, kayan pencere 3 s, açılma ort + 1.4σ, kapanma ort + 0.6σ, en kısa darbe 15 ms, 3 birim sessizlikte harf, 7 birimde kelime. 6 birimden uzun açık darbeler (ön sinyal) WPM tahminine katılmaz ve eleman sayılmaz.

- [ ] **Adım 1: Başarısız testleri yaz**

```ts
for (const wpm of [5, 10, 15]) {
  const d = new SignalDecoder();
  for (const s of synthBrightness(textToMorse('PARIS SOS 73'), wpm, 30, { noise: 0.03, seed: 1 })) d.push(s.v, s.t);
  expect(d.text()).toBe('PARIS SOS 73');
}
const d2 = new SignalDecoder();
for (const s of synthBrightness(textToMorse('HELLO'), 10, 30, { noise: 0.02, low: 0.55, high: 0.75, seed: 2 })) d2.push(s.v, s.t);
expect(d2.text()).toBe('HELLO');
const d3 = new SignalDecoder();
for (let i = 0; i < 300; i++) d3.push(0.2 + seededNoise(i) * 0.02, i * 33);
expect(d3.text()).toBe('');
```

- [ ] **Adım 2:** → FAIL.
- [ ] **Adım 3:** Uygula.
- [ ] **Adım 4:** → PASS. 15 WPM geçmezse sabitleri ayarla (spec izin veriyor), değişikliği commit mesajında belirt.
- [ ] **Adım 5:** Commit: `feat(decode): adaptive light signal decoder with wpm estimation`

### Task 7: (Görev 7) Işık kaynağı takibi ve seçimi

**Dosyalar:**
- Oluştur: `src/track/light-tracker.ts`, `src/track/source-selector.ts`
- Test: `tests/tracker.test.ts`

**Arayüzler:**
- Üretir:
  - `GRID_W = 80`, `GRID_H = 60`
  - `type Box = { x0: number; y0: number; x1: number; y1: number }` (hücre, dahil)
  - `type LightSource = { id: number; cx: number; cy: number; box: Box; brightness: number }` (cx, cy 0..1)
  - `class LightTracker { update(grid: Float32Array, tMs: number): LightSource[]; reset(): void }` — eşik `min + 0.65·(max−min)` ve ≥ 0.45, bileşen ≥ 4 hücre, eşleşme mesafesi 0.12, zaman aşımı 1500 ms, en fazla 4 kaynak. Kararan kaynak zaman aşımına kadar son `box` ile listede kalır.
  - `sampleBrightness(grid: Float32Array, box: Box, pad?: number): number` (varsayılan pad 1)
  - `class SourceSelector { update(sources: LightSource[], grid: Float32Array, tMs: number): { selectedId: number | null; box: Box | null; brightness: number | null }; selectAt(cx: number, cy: number): void; clearManual(): void }` — otomatik: son 2 s'de `sampleBrightness` std. sapması en yüksek kaynak; değişim için mevcut seçimden %30 yüksek olmalı. `selectAt`: 0.12 içindeki en yakın kaynağı kilitler, yoksa noktanın etrafında 5×5 sabit kutu.

- [ ] **Adım 1: Başarısız testleri yaz** (sentetik ızgaralar; `runScenario`, `toContainCell` test dosyasında)

```ts
const sel = runScenario({ steady: [20, 20], blinking: [60, 40], frames: 120 });
expect(sel.lastBox).toContainCell(60, 40);
expect(sel.idStableAcrossOff).toBe(true);
const sel2 = runScenario({ steady: [20, 20], blinking: [60, 40], frames: 60, tapAt: [20 / 80, 20 / 60] });
expect(sel2.lastBox).toContainCell(20, 20);
expect(new LightTracker().update(new Float32Array(80 * 60).fill(0.1), 0)).toEqual([]);
```

- [ ] **Adım 2:** → FAIL.
- [ ] **Adım 3:** Uygula.
- [ ] **Adım 4:** → PASS.
- [ ] **Adım 5:** Commit: `feat(track): multi-light tracking with auto and tap selection`

### Task 8: (Görev 8) Ekran ışığı oynatıcı

**Dosyalar:**
- Oluştur: `src/send/player.ts`
- Test: `tests/player.test.ts`

**Arayüzler:**
- Tüketir: `Segment`, `unitMs` (Görev 2).
- Üretir: `type Clock = { now(): number; setTimeout(fn: () => void, ms: number): unknown; clearTimeout(h: unknown): void }`; `playSegments(segments: Segment[], opts: { wpm: number; preamble?: boolean; onChange: (on: boolean) => void; clock?: Clock }): { stop(): void; done: Promise<void>; totalMs: number }` — her segment `başlangıç + kümülatif süre`ye zamanlanır (kayma birikmez); `stop()` `onChange(false)` çağırır ve `done`'u çözer.

- [ ] **Adım 1: Başarısız testleri yaz** (sahte saat; `recordPlay` yardımcı `[ms, on]` listesi döner)

```ts
expect(recordPlay(morseToSegments('. -'), { wpm: 10, preamble: true })).toEqual(
  [[0, true], [1000, false], [1840, true], [1960, false], [2320, true], [2680, false]]);
expect(playSegments(morseToSegments('. -'), { wpm: 10, onChange() {}, clock: fake }).totalMs).toBe(1680);
const h = playSegments(morseToSegments('...'), { wpm: 10, onChange: spy, clock: fake });
h.stop(); await h.done; expect(spy).toHaveBeenLastCalledWith(false);
```

- [ ] **Adım 2:** → FAIL.
- [ ] **Adım 3:** Uygula.
- [ ] **Adım 4:** → PASS.
- [ ] **Adım 5:** Commit: `feat(send): drift-free screen light player`

### Task 9: (Görev 9) Arayüz kabuğu, i18n ve Gönder sekmesi

**Dosyalar:**
- Oluştur: `src/ui/i18n.ts`, `src/ui/shell.ts`, `src/ui/send-tab.ts`, `src/ui/outgoing.ts`, `src/ui/beep.ts`, `src/ui/wakelock.ts`, `src/styles.css`
- Değiştir: `src/main.ts`, `index.html`
- Test: `tests/i18n.test.ts`, `tests/outgoing.test.ts`

**Arayüzler:**
- Tüketir: Görev 2, 3, 5, 8.
- Üretir:
  - `t(key: MessageKey, vars?: Record<string, string | number>): string`, `setLang(l: 'tr' | 'en'): void`, `tr`, `en` sözlükleri.
  - `validateOutgoing(text: string, mode: 'plain' | 'crypto'): { ok: true } | { ok: false; reason: 'empty' | 'unsupported' | 'tooLong'; dropped?: string[] }`
  - `prepareOutgoing(text: string, mode: 'plain' | 'crypto', password?: string): Promise<{ morse: string; estMs: (wpm: number) => number }>`
  - Sekmeler: Gönder / Al / Çöz; koyu tema, büyük dokunma hedefleri.
  - Gönder: metin kutusu, Düz/Kripto anahtarı + şifre alanı, WPM kaydırıcısı (5–20, 10), bip anahtarı, mors önizlemesi, tahmini süre; "Işıkla gönder" (tam ekran, dokununca durur), "GIF paylaş" (Web Share `files`, yoksa indirme), "Mors metnini kopyala". Kripto + canlı ışıkta "Kripto için GIF veya metin önerilir" notu. Geçersiz durumda düğmeler devre dışı ve neden gösterilir.

- [ ] **Adım 1: Başarısız testleri yaz**

```ts
expect(Object.keys(en).sort()).toEqual(Object.keys(tr).sort());
expect(validateOutgoing('😀', 'plain')).toEqual({ ok: false, reason: 'unsupported', dropped: ['😀'] });
expect(validateOutgoing('   ', 'plain')).toEqual({ ok: false, reason: 'empty' });
expect(validateOutgoing('a'.repeat(301), 'plain')).toMatchObject({ ok: false, reason: 'tooLong' });
expect(validateOutgoing('😀', 'crypto')).toEqual({ ok: true });
expect(validateOutgoing('a'.repeat(201), 'crypto')).toMatchObject({ ok: false, reason: 'tooLong' });
```

- [ ] **Adım 2:** → FAIL.
- [ ] **Adım 3:** Uygula.
- [ ] **Adım 4:** `npm test` → PASS; `npm run build` → hatasız.
- [ ] **Adım 5:** Commit: `feat(ui): app shell, i18n and send tab`

### Task 10: (Görev 10) Al sekmesi (kamera + takip + canlı çözme)

**Dosyalar:**
- Oluştur: `src/camera/capture.ts`, `src/receive/pipeline.ts`, `src/ui/receive-tab.ts`, `src/ui/password-dialog.ts`
- Test: `tests/receive-pipeline.test.ts`

**Arayüzler:**
- Tüketir: Görev 3, 6, 7.
- Üretir:
  - `class CaptureError extends Error { kind: 'insecure' | 'denied' | 'nocamera' | 'unknown' }`
  - `startCapture(video: HTMLVideoElement, onGrid: (grid: Float32Array, tMs: number) => void): Promise<{ stop(): void }>` — `facingMode: 'environment'`, 30 fps tercih; `requestVideoFrameCallback` (yoksa `requestAnimationFrame`) ile her karede 80×60 luma (0..1) ızgarası.
  - `type ReceiveState = { sources: LightSource[]; selected: Box | null; level: number | null; wpm: number | null; text: string; morse: string; message: Message }`
  - `class ReceivePipeline { constructor(onUpdate: (s: ReceiveState) => void); pushGrid(grid: Float32Array, tMs: number): void; selectAt(cx: number, cy: number): void; reset(): void }`
  - `askPassword(): Promise<string | null>`
  - Arayüz: video, kaynak çerçeveleri (seçili vurgulu), dokununca `selectAt`, parlaklık çubuğu, WPM, canlı metin, Sıfırla/Kopyala. `message.kind === 'crypto'` ve 3 s yeni karakter yoksa şifre ister; sonuç metin / "şifre yanlış" / "iletim hatası, tekrar okut". Kamera hatası sekme içinde `t('camera.<kind>')` ile gösterilir.

- [ ] **Adım 1: Başarısız test yaz** (`synthGrids` test yardımcısı)

```ts
const p = new ReceivePipeline(s => (last = s));
for (const f of synthGrids(textToMorse('HI'), { wpm: 10, blink: [60, 40], steady: [20, 20] })) p.pushGrid(f.grid, f.t);
expect(last.text).toBe('HI');
expect(last.message).toEqual({ kind: 'plain', text: 'HI' });
```

- [ ] **Adım 2:** → FAIL.
- [ ] **Adım 3:** Uygula.
- [ ] **Adım 4:** `npm test` → PASS; `npm run build` → hatasız.
- [ ] **Adım 5:** Commit: `feat(ui): camera receive tab with light tracking`

### Task 11: (Görev 11) Çöz sekmesi (resim/GIF içe aktarma, metin yapıştırma)

**Dosyalar:**
- Oluştur: `src/strip/from-image.ts`, `src/decode/resolve.ts`, `src/ui/decode-tab.ts`
- Test: `tests/resolve.test.ts`

**Arayüzler:**
- Tüketir: Görev 2, 3, 4, 8; `askPassword` (Görev 10).
- Üretir:
  - `bitmapFromFile(file: Blob): Promise<Bitmap>` — `createImageBitmap` → tuval → `getImageData` (GIF'te ilk kare); 2000 px'ten büyükse orantılı küçültür.
  - `resolveMorse(morse: string, getPassword: () => Promise<string | null>): Promise<{ kind: 'plain'; text: string } | { kind: 'crypto'; result: DecryptResult } | { kind: 'cancelled' }>`
  - Arayüz: "Resim/GIF seç" + sürükle-bırak, "Mors metni yapıştır" alanı, sonuç kartı + "Işık olarak oynat". Şerit yoksa `t('decode.noStrip')`.

- [ ] **Adım 1: Başarısız testleri yaz**

```ts
expect(await resolveMorse(textToMorse('SELAM'), never)).toEqual({ kind: 'plain', text: 'SELAM' });
const ct = await encryptToText('gizli', 'k');
expect(await resolveMorse(textToMorse(ct), async () => 'k')).toEqual({ kind: 'crypto', result: { ok: true, text: 'gizli' } });
expect(await resolveMorse(textToMorse(ct), async () => null)).toEqual({ kind: 'cancelled' });
```

- [ ] **Adım 2:** → FAIL.
- [ ] **Adım 3:** Uygula.
- [ ] **Adım 4:** `npm test` → PASS; `npm run build` → hatasız.
- [ ] **Adım 5:** Commit: `feat(ui): decode tab for images, gifs and pasted morse`

### Task 12: (Görev 12) İnternetsiz PWA, belgeler, açık depo ve yayın

**Dosyalar:**
- Değiştir: `vite.config.ts` (`VitePWA({ registerType: 'autoUpdate', workbox: { globPatterns: ['**/*.{js,css,html,svg,png,webmanifest}'] }, manifest: { name, short_name, start_url: '.', display: 'standalone', theme_color, icons } })`), `package.json` (`test:dist`)
- Oluştur: `public/icon.svg`, `public/icon-192.png`, `public/icon-512.png` (yeni basit ikon; iOS ikonu kopyalanmaz), `README.md` (TR + EN; kripto uyarısı: eğlence amaçlı, gizlilik şifreden gelir), `FORMATS.md` (şerit geometrisi, kripto paket düzeni, önek, ön sinyal, sürüm; sabit salt/IV ile örnek paket ve `docs/vectors/` altında örnek şerit PNG), `.github/workflows/deploy.yml` (`actions/deploy-pages`; `main` push'unda `npm ci && npm test && npm run build && npm run test:dist`)
- Test: `tests-dist/offline.test.ts`

- [ ] **Adım 1: Başarısız test yaz** (`npm run build` sonrası çalışır)

```ts
expect(existsSync('dist/sw.js')).toBe(true);
for (const f of readdirSync('dist/assets')) expect(swSource).toContain(f);
expect(grepSrc(/\bfetch\(|https?:\/\/(?!www\.w3\.org)/)).toEqual([]);
```

- [ ] **Adım 2:** → FAIL.
- [ ] **Adım 3:** Uygula.
- [ ] **Adım 4:** `npm run build && npm run test:dist` → PASS.
- [ ] **Adım 5:** Commit: `feat: offline pwa, docs and pages deploy`
- [ ] **Adım 6 (kontrolcü yapar, alt ajan değil): Herkese açık depoyu oluştur — önce kullanıcıdan açık onay al.** Onaydan sonra `gh repo create morse-light-web --public --source . --push`, ardından `gh api -X POST repos/{owner}/morse-light-web/pages -f build_type=workflow`.
- [ ] **Adım 7 (kontrolcü + kullanıcı): Canlı ve cihaz kontrolü** — Actions yeşil; Pages URL HTTP 200; telefonda kamera ile gerçek fener okuma, WhatsApp/Telegram'dan geçen GIF'i Çöz sekmesinde okuma, uçak modunda açılış.
