import { resolveMorse } from '../decode/resolve';
import { parseMorseInput } from '../morse/morse-text';
import { morseToSegments } from '../morse/timing';
import { readStrip } from '../strip/read';
import { bitmapFromFile } from '../strip/from-image';
import type { Bitmap } from '../strip/bitmap';
import { onLangChange, t } from './i18n';
import { runLightOverlay } from './light-overlay';
import { askPassword } from './password-dialog';

const PLAY_WPM = 10;

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Partial<HTMLElementTagNameMap[K]> & { className?: string } = {},
): HTMLElementTagNameMap[K] {
  return Object.assign(document.createElement(tag), props);
}

type Outcome =
  | { kind: 'text'; text: string }
  | { kind: 'wrongPassword' }
  | { kind: 'transmissionError' }
  | { kind: 'cancelled' };

type Shown = { morse: string; outcome: Outcome };
type Notice = { key: 'decode.loadError' | 'decode.noStrip' | 'decode.notMorse' | 'decode.reading' } | null;

export type DecodeTabHandle = { setActive(active: boolean): void };

/** Builds the Decode tab inside `container`. */
export function mountDecodeTab(container: HTMLElement): DecodeTabHandle {
  let active = false;
  let seq = 0; // invalidates in-flight loads/decodes when a newer one starts
  let notice: Notice = null;
  let shown: Shown | null = null;
  let flash: 'decode.copied' | 'decode.copyFailed' | null = null;
  let flashTimer: ReturnType<typeof setTimeout> | undefined;
  let playing = false;

  const root = el('div', { className: 'decode-tab' });

  // --- image input
  const drop = el('div', { className: 'drop-zone' });
  drop.setAttribute('role', 'group');
  const dropHint = el('p');
  const fileInput = el('input', { type: 'file', accept: 'image/*,video/*' });
  fileInput.hidden = true;
  const pickBtn = el('button', { type: 'button', className: 'primary' });
  const thumbBox = el('div');
  drop.append(dropHint, pickBtn, fileInput, thumbBox);

  // --- text input
  const textLabel = el('label', { htmlFor: 'decode-text' });
  const textArea = el('textarea', { id: 'decode-text', rows: 3 });
  textArea.autocapitalize = 'off';
  textArea.spellcheck = false;
  textArea.style.fontFamily = 'ui-monospace, SFMono-Regular, Menlo, monospace';
  const decodeBtn = el('button', { type: 'button' });

  // --- messages and result
  const noticeEl = el('p', { className: 'msg error' });
  noticeEl.setAttribute('role', 'alert');
  const resultEl = el('div');
  resultEl.setAttribute('aria-live', 'polite');
  const toast = el('div', { className: 'toast' });
  toast.setAttribute('role', 'status');

  root.append(drop, textLabel, textArea, decodeBtn, noticeEl, resultEl, toast);
  container.append(root);

  // ---------- rendering
  function renderNotice(): void {
    noticeEl.textContent = notice ? t(notice.key) : '';
    noticeEl.classList.toggle('error', notice?.key !== 'decode.reading');
    noticeEl.setAttribute('role', notice?.key === 'decode.reading' ? 'status' : 'alert');
  }

  function renderResult(): void {
    resultEl.textContent = '';
    if (!shown) return;
    const { morse, outcome } = shown;
    const card = el('div', { className: 'result-card' });
    card.append(el('h2', { textContent: t('decode.resultTitle') }));

    const actions = el('div', { className: 'actions' });
    if (outcome.kind === 'text') {
      card.append(
        el('p', { className: 'result-text', textContent: outcome.text === '' ? t('decode.resultEmpty') : outcome.text }),
      );
      const copy = el('button', { type: 'button', textContent: t('decode.copyText') });
      copy.disabled = outcome.text === '';
      copy.addEventListener('click', () => void copyOut(outcome.text));
      actions.append(copy);
    } else if (outcome.kind === 'cancelled') {
      card.append(el('p', { className: 'msg warn', textContent: t('decode.cancelled') }));
      actions.append(tryAgainBtn(morse));
    } else if (outcome.kind === 'wrongPassword') {
      card.append(el('p', { className: 'msg error', textContent: t('decode.wrongPassword') }));
      actions.append(tryAgainBtn(morse));
    } else {
      card.append(el('p', { className: 'msg error', textContent: t('decode.transmissionError') }));
    }

    card.append(el('p', { className: 'sub', textContent: t('decode.morseLabel') }));
    card.append(el('div', { className: 'preview', textContent: morse }));
    const play = el('button', { type: 'button', className: 'primary', textContent: t('decode.playLight') });
    play.disabled = playing;
    play.addEventListener('click', () => playLight(morse));
    actions.prepend(play);
    card.append(actions);
    resultEl.append(card);
  }

  function tryAgainBtn(morse: string): HTMLButtonElement {
    const b = el('button', { type: 'button', textContent: t('decode.tryAgain') });
    b.addEventListener('click', () => void decodeMorse(morse));
    return b;
  }

  function renderStatic(): void {
    drop.setAttribute('aria-label', t('decode.dropLabel'));
    dropHint.textContent = t('decode.dropHint');
    pickBtn.textContent = t('decode.pickBtn');
    textLabel.textContent = t('decode.textLabel');
    textArea.placeholder = t('decode.textPlaceholder');
    decodeBtn.textContent = t('decode.decodeBtn');
    const img = thumbBox.querySelector('canvas');
    img?.setAttribute('aria-label', t('decode.previewAlt'));
    renderNotice();
    renderResult();
    if (flash) toast.textContent = t(flash);
  }

  function showToast(key: 'decode.copied' | 'decode.copyFailed'): void {
    flash = key;
    toast.textContent = t(key);
    toast.classList.add('show');
    clearTimeout(flashTimer);
    flashTimer = setTimeout(() => {
      toast.classList.remove('show');
      flash = null;
    }, 1800);
  }

  // ---------- actions
  async function decodeMorse(morse: string): Promise<void> {
    const mySeq = ++seq;
    notice = null;
    renderNotice();
    const res = await resolveMorse(morse, () => askPassword());
    if (mySeq !== seq) return;
    let outcome: Outcome;
    if (res.kind === 'plain') outcome = { kind: 'text', text: res.text };
    else if (res.kind === 'cancelled') outcome = { kind: 'cancelled' };
    else if (res.result.ok) outcome = { kind: 'text', text: res.result.text };
    else outcome = res.result.error === 'password' ? { kind: 'wrongPassword' } : { kind: 'transmissionError' };
    shown = { morse, outcome };
    renderResult();
    revealResult();
  }

  // The result card sits below the textarea; on phones it is off-screen
  // right after an image loads, so bring it into view.
  function revealResult(): void {
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    resultEl.scrollIntoView?.({ behavior: reduce ? 'auto' : 'smooth', block: 'nearest' });
  }

  // The button decodes the pasted text only; while the box is empty it is
  // disabled so a click can never wipe an image result.
  function syncDecodeBtn(): void {
    decodeBtn.disabled = textArea.value.trim() === '';
  }

  function showThumb(bmp: Bitmap): void {
    thumbBox.textContent = '';
    const canvas = el('canvas', { className: 'thumb' });
    canvas.width = bmp.width;
    canvas.height = bmp.height;
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', t('decode.previewAlt'));
    const ctx = canvas.getContext('2d');
    ctx?.putImageData(new ImageData(new Uint8ClampedArray(bmp.data), bmp.width, bmp.height), 0, 0);
    thumbBox.append(canvas);
  }

  async function loadFile(file: Blob): Promise<void> {
    const mySeq = ++seq;
    shown = null;
    notice = { key: 'decode.reading' };
    renderNotice();
    renderResult();
    let bmp: Bitmap;
    try {
      bmp = await bitmapFromFile(file);
    } catch {
      if (mySeq !== seq) return;
      thumbBox.textContent = '';
      notice = { key: 'decode.loadError' };
      renderNotice();
      return;
    }
    if (mySeq !== seq) return;
    showThumb(bmp);
    const morse = readStrip(bmp);
    if (!morse || !/[.-]/.test(morse)) {
      notice = { key: 'decode.noStrip' };
      renderNotice();
      return;
    }
    await decodeMorse(morse);
  }

  function decodeTyped(): void {
    const morse = parseMorseInput(textArea.value);
    if (morse === '' || !/[.-]/.test(morse)) {
      ++seq;
      shown = null;
      notice = { key: 'decode.notMorse' };
      renderNotice();
      renderResult();
      return;
    }
    void decodeMorse(morse);
  }

  function playLight(morse: string): void {
    if (playing) return;
    playing = true;
    renderResult();
    runLightOverlay({
      wpm: PLAY_WPM,
      preamble: true,
      beep: false,
      getSegments: () => morseToSegments(morse),
    })
      .catch(() => {})
      .finally(() => {
        playing = false;
        renderResult();
      });
  }

  async function copyOut(text: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(text);
      showToast('decode.copied');
    } catch {
      const ta = el('textarea', { value: text, readOnly: true, className: 'offscreen' });
      document.body.append(ta);
      ta.select();
      let ok = false;
      try {
        ok = document.execCommand('copy');
      } catch {
        ok = false;
      }
      ta.remove();
      showToast(ok ? 'decode.copied' : 'decode.copyFailed');
    }
  }

  // ---------- events
  pickBtn.addEventListener('click', () => fileInput.click());
  fileInput.addEventListener('change', () => {
    const f = fileInput.files?.[0];
    fileInput.value = '';
    if (f) void loadFile(f);
  });
  decodeBtn.addEventListener('click', decodeTyped);
  textArea.addEventListener('input', syncDecodeBtn);
  syncDecodeBtn();

  drop.addEventListener('dragover', (e) => {
    e.preventDefault();
    drop.classList.add('over');
  });
  drop.addEventListener('dragleave', () => drop.classList.remove('over'));
  drop.addEventListener('drop', (e) => {
    e.preventDefault();
    drop.classList.remove('over');
    const f = e.dataTransfer?.files[0];
    if (f) void loadFile(f);
  });

  window.addEventListener('paste', (e) => {
    if (!active) return;
    const guard = 'input,dialog,[contenteditable]'; // textarea handled below
    const target = e.target instanceof Element ? e.target : null;
    const focused = document.activeElement;
    if (target?.closest(guard) || focused?.closest(guard)) return; // native paste (inputs, password dialog)
    const data = e.clipboardData;
    if (!data) return;
    const imageItem = Array.from(data.items).find((i) => i.kind === 'file' && i.type.startsWith('image/'));
    const file = imageItem?.getAsFile();
    if (file) {
      e.preventDefault();
      void loadFile(file);
      return;
    }
    if (target?.closest('textarea') || focused?.closest('textarea')) return; // native text paste
    const text = data.getData('text/plain');
    if (text) {
      e.preventDefault();
      textArea.value = text;
      syncDecodeBtn();
    }
  });

  onLangChange(renderStatic);
  renderStatic();

  return {
    setActive(on: boolean): void {
      active = on;
    },
  };
}
