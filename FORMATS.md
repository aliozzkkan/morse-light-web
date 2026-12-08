# Morse Light formats (v1)

This document describes the on-the-wire formats of Morse Light, format version **1**. Test vectors
live in `docs/vectors/` and are checked by `tests/vectors.test.ts`.

## 1. Morse text

Canonical text: `.` dot, `-` dash, one space between letters, ` / ` between words. Input is
normalised first (`·•∙⋅` to `.`, `–—−_‒` to `-`, `|` to `/`, whitespace collapsed). Characters:
A-Z, 0-9 and common punctuation; Turkish letters are folded (Ç→C, Ğ→G, İ/ı→I, Ö→O, Ş→S, Ü→U).
Example: `SOS` is `... --- ...`.

## 2. Timing

Unit = `1200 / WPM` ms (PARIS). Dit 1 unit on, dah 3, gap inside a letter 1, between letters 3,
between words 7. Playback ends with a 7-unit off segment. Every light transmission (screen flash and
each GIF loop) starts with the **preamble**: 1000 ms on followed by 7 units off, so a receiver can
calibrate its threshold and speed, and knows where a message begins.

## 3. Data strip

A white-on-black bitmap (255 / 0), width `W` px, unit `u` px. `renderStrip` defaults to unit 4; the
GIF (section 4) uses unit 6 at width 480, so the strip survives chat apps downscaling it. Coordinates
below are in units, x to the right, y down.

- Height: `(4 + n*4 + (n-1)*4 + 4) * u` for `n` lines. 4 units black margin top/bottom; each line is
  4 units tall; lines are 8 units apart (top to top, 4 units of black between).
- Each line starts at x = 2 with a **start block**: white, 5 units wide, 4 units tall.
- After it: a gap of 7 units if the line begins a word, otherwise 2 units. Then the letters.
- Elements: dit = 1 unit wide, dah = 3 units wide, 1 unit black between elements of a letter,
  3 units between letters, 7 units between words (all white bars are 4 units tall).
- A line holds at most `floor((W - 4u) / u)` units (including the leading 2). Lines break only
  between letters; a letter that cannot fit on a line is an error.
- Readers locate the strip by image analysis (Otsu threshold, connected components), so it can be
  scaled, embedded, blurred or recompressed; it stays readable down to roughly 40 % scale for the GIF's
  unit 6.

Vector: `docs/vectors/strip-sos-unit4.png` is `renderStrip('... --- ...', { width: 240, unit: 4 })` (240x48).

## 4. GIF

Width 480 px (default). Layout, top to bottom: a **light area** 320 px high, then the data strip
(unit 6, not the strip's default 4) containing the full message.

- Palette (4 colours): `#000000`, `#FFFFFF`, `#FFF6D5` (light on), `#222222` (light off).
- The light is a disc of radius 110 px centred in the light area.
- Every loop starts with the **preamble** (section 2): frame 1 is the light on for 1000 ms, frame 2
  the light off for 7 units. Then one frame per timing segment of the message (on/off); frame delay =
  segment duration in centiseconds (rounded). The message ends with its 7-unit off segment, so the
  next loop's preamble follows a word gap.
- Frame 1 covers the whole canvas (light area and strip). Every later frame is a sub-rectangle
  covering only the disc's bounding box, with disposal method 1 (do not dispose), so the strip
  persists.
- Loops forever (NETSCAPE2.0 repeat 0). A camera reading the light layer starts a new message at
  every preamble, so the repeated copies are not concatenated.

## 5. Encrypted message

Optional password protection. Plaintext is the raw UTF-8 of the text exactly as typed: it is **not**
normalised (no Turkish folding, no character filtering), so any text including emoji survives. The
sender limits it to 200 characters (graphemes) and 600 UTF-8 bytes.

Packet (bytes):

```
0x01 | salt (8) | iv (12) | ciphertext + GCM tag (plaintext length + 16) | crc16 (2, big-endian)
```

- Key: PBKDF2-HMAC-SHA256, 200000 iterations, 32 bytes, salt from the packet, password as UTF-8.
- Cipher: AES-256-GCM, 12-byte IV from the packet, 16-byte tag appended to the ciphertext, no AAD.
- CRC: CRC-16/CCITT-FALSE (poly 0x1021, init 0xFFFF, no reflection, no xorout) over all bytes before it.
  A bad CRC means "transmission error"; a good CRC with a failed GCM tag means "wrong password".
- Text form: `ZZKX` + Base32 (RFC 4648 alphabet `A-Z2-7`, **unpadded**) of the packet. The text is
  then sent as ordinary Morse (letters and digits 2-7 only). `ZZKX` marks the message as encrypted.
  Receivers treat decoded text containing `ZZKX` as encrypted and take the text from the **last**
  `ZZKX` up to the end of that word (Base32 characters only), ignoring noise letters around it.

### Test vector

- Password: `morse-light`
- Plaintext: `HELLO WORLD`
- Salt: `01 02 03 04 05 06 07 08`
- IV: `10 11 12 13 14 15 16 17 18 19 1a 1b`
- Packet text (`docs/vectors/packet.txt`):

```
ZZKXAEAQEAYEAUDAOCAQCEJBGFAVCYLRQGI2DORHHDDLGUPCRRKY3ER7MMLXXLEDGW3IBL7TNEX4RSJ57BJZ
```

Production code always draws salt and IV randomly; the vector is built by an independent
re-implementation in `tests/vectors.test.ts` and verified with `decryptFromText`.
