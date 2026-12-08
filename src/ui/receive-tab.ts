import { startCapture, CaptureError } from '../camera/capture';
import { ReceivePipeline, displayText } from '../receive/pipeline';
import type { ReceiveState } from '../receive/pipeline';
import { decryptFromText, isWellFormedCipher } from '../crypto/packet';
import { textToMorse } from '../morse/morse-text';
import { GRID_H, GRID_W } from '../track/light-tracker';
import { setActivity } from './activity';
import { onLangChange, t } from './i18n';
import { askPassword } from './password-dialog';

const CRYPTO_IDLE_MS = 3000;
const ACCENT = '#fff6d5';

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Partial<HTMLElementTagNameMap[K]> & { className?: string } = {},
): HTMLElementTagNameMap[K] {
  return Object.assign(document.createElement(tag), props);
}

export type ReceiveTabHandle = { setActive(active: boolean): void };

/** Builds the Receive tab inside `container` and returns lifecycle control for the shell. */
export function mountReceiveTab(container: HTMLElement): ReceiveTabHandle {
  let active = false;
  let capture: { stop(): void } | null = null;
  let starting = false;
  let cameraError: string | null = null; // camera.<kind> key
  let state: ReceiveState | null = null;
  let lastFrameT = 0;
  let seenChanges = 0;
  let notice = false;
  let noticeTimer: ReturnType<typeof setTimeout> | undefined;
  let toastTimer: ReturnType<typeof setTimeout> | undefined;
  let dialogOpen = false;
  let flowSeq = 0;
  let promptedFor: string | null = null;
  let resultText: string | null = null;
  let resultError: 'wrongPassword' | 'transmissionError' | null = null;

  const root = el('div', { className: 'receive-tab' });

  const hint = el('p', { className: 'duration' });
  const stage = el('div', { className: 'stage' });
  const video = el('video', { className: 'cam' });
  video.muted = true;
  video.playsInline = true;
  video.setAttribute('playsinline', '');
  const overlay = el('canvas', { className: 'cam-overlay' });
  stage.append(video, overlay);

  const camErr = el('p', { className: 'msg error' });
  camErr.setAttribute('role', 'alert');
  const camBtns = el('div', { className: 'actions two' });
  const startBtn = el('button', { type: 'button', className: 'primary' });
  const stopBtn = el('button', { type: 'button' });
  const autoBtn = el('button', { type: 'button' });
  camBtns.append(startBtn, stopBtn, autoBtn);

  const levelRow = el('div', { className: 'level-row' });
  const levelLabel = el('span');
  const levelBar = el('div', { className: 'level-bar' });
  levelBar.setAttribute('role', 'meter');
  levelBar.setAttribute('aria-valuemin', '0');
  levelBar.setAttribute('aria-valuemax', '1');
  const levelFill = el('div', { className: 'level-fill' });
  levelBar.append(levelFill);
  const wpmEl = el('span', { className: 'wpm' });
  levelRow.append(levelLabel, levelBar, wpmEl);

  const noticeEl = el('p', { className: 'msg warn' });
  noticeEl.setAttribute('role', 'status');
  const textTitle = el('h2', { className: 'sub' });
  const textEl = el('div', { className: 'live-text' });
  textEl.setAttribute('aria-live', 'polite');
  const morseLabel = el('p', { className: 'duration', id: 'receive-morse-label' });
  const morseEl = el('div', { className: 'live-morse' });
  morseEl.setAttribute('aria-labelledby', 'receive-morse-label');

  const actions = el('div', { className: 'actions two' });
  const resetBtn = el('button', { type: 'button' });
  const copyBtn = el('button', { type: 'button' });
  const decryptBtn = el('button', { type: 'button', className: 'primary' });
  actions.append(resetBtn, copyBtn, decryptBtn);

  const cryptoMsg = el('p', { className: 'msg' });
  const resultCard = el('div', { className: 'result-card' });
  resultCard.setAttribute('role', 'status');
  const resultTitle = el('h2', { className: 'sub' });
  const resultBody = el('div', { className: 'live-text' });
  resultCard.append(resultTitle, resultBody);
  const resultMsg = el('p', { className: 'msg error' });
  resultMsg.setAttribute('role', 'alert');

  const toast = el('div', { className: 'toast' });
  toast.setAttribute('role', 'status');

  root.append(hint, stage, camErr, camBtns, levelRow, noticeEl, textTitle, textEl, morseLabel, morseEl, actions, cryptoMsg, resultCard, resultMsg, toast);

  const pipeline = new ReceivePipeline(onState);

  // ---------- camera
  async function start(): Promise<void> {
    if (capture || starting) return;
    starting = true;
    cameraError = null;
    // New camera session: forget everything from the previous one.
    pipeline.reset();
    lastFrameT = 0;
    seenChanges = 0;
    promptedFor = null;
    resultText = null;
    resultError = null;
    renderLive();
    renderControls();
    try {
      const c = await startCapture(video, (grid, tMs) => {
        lastFrameT = tMs; // frame clock, used for the idle check
        pipeline.pushGrid(grid, tMs);
      }, () => {
        stop();
        cameraError = 'camera.ended';
        renderControls();
      });
      if (!active || document.hidden) c.stop(); // left the tab / hid the page while the permission prompt was open
      else {
        capture = c;
        setActivity('receiving', true);
      }
    } catch (e) {
      cameraError = `camera.${e instanceof CaptureError ? e.kind : 'unknown'}`;
    } finally {
      starting = false;
      renderControls();
      drawOverlay();
    }
  }

  function stop(): void {
    capture?.stop();
    capture = null;
    setActivity('receiving', false);
    renderControls();
    drawOverlay();
  }

  startBtn.addEventListener('click', () => void start());
  stopBtn.addEventListener('click', stop);
  autoBtn.addEventListener('click', () => pipeline.clearManual());
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) stop();
  });

  // ---------- overlay geometry (video is object-fit: contain)
  function mapping(): { s: number; ox: number; oy: number; w: number; h: number } | null {
    const cw = overlay.clientWidth;
    const ch = overlay.clientHeight;
    const vw = video.videoWidth;
    const vh = video.videoHeight;
    if (!cw || !ch || !vw || !vh) return null;
    const s = Math.min(cw / vw, ch / vh);
    const w = vw * s;
    const h = vh * s;
    return { s, ox: (cw - w) / 2, oy: (ch - h) / 2, w, h };
  }

  function drawOverlay(): void {
    const dpr = window.devicePixelRatio || 1;
    const cw = overlay.clientWidth;
    const ch = overlay.clientHeight;
    if (overlay.width !== Math.round(cw * dpr) || overlay.height !== Math.round(ch * dpr)) {
      overlay.width = Math.round(cw * dpr);
      overlay.height = Math.round(ch * dpr);
    }
    const ctx = overlay.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cw, ch);
    const m = mapping();
    if (!m || !state || !capture) return;
    const rect = (b: { x0: number; y0: number; x1: number; y1: number }): [number, number, number, number] => [
      m.ox + (b.x0 / GRID_W) * m.w,
      m.oy + (b.y0 / GRID_H) * m.h,
      ((b.x1 - b.x0 + 1) / GRID_W) * m.w,
      ((b.y1 - b.y0 + 1) / GRID_H) * m.h,
    ];
    ctx.lineWidth = 1;
    ctx.strokeStyle = 'rgba(255,255,255,.55)';
    for (const s of state.sources) {
      if (s.id === state.selectedId) continue;
      ctx.strokeRect(...rect(s.box));
    }
    if (state.selected) {
      ctx.lineWidth = 3;
      ctx.strokeStyle = ACCENT;
      ctx.strokeRect(...rect(state.selected));
    }
  }

  overlay.addEventListener('click', (e) => {
    const m = mapping();
    if (!m) return;
    const r = overlay.getBoundingClientRect();
    const cx = (e.clientX - r.left - m.ox) / m.w;
    const cy = (e.clientY - r.top - m.oy) / m.h;
    if (cx < 0 || cx > 1 || cy < 0 || cy > 1) return;
    pipeline.selectAt(cx, cy);
  });

  // ---------- state
  function onState(s: ReceiveState): void {
    state = s;
    if (s.sourceChanges < seenChanges) {
      seenChanges = s.sourceChanges; // pipeline was reset
      promptedFor = null;
    } else if (s.sourceChanges !== seenChanges) {
      seenChanges = s.sourceChanges;
      promptedFor = null;
      resultText = null;
      resultError = null;
      showNotice();
    }
    renderLive();
    drawOverlay();
    maybePrompt();
  }

  function showNotice(): void {
    notice = true;
    noticeEl.textContent = t('receive.sourceChanged');
    clearTimeout(noticeTimer);
    noticeTimer = setTimeout(() => {
      notice = false;
      noticeEl.textContent = '';
    }, 3000);
  }

  /** Cipher of a message that a preamble already ended (e.g. a looping GIF), if any. */
  function completeCipher(): string | null {
    const prev = state?.previous?.message;
    return prev?.kind === 'crypto' ? prev.cipherText : null;
  }

  /**
   * The cipher to decrypt: the message being received, unless it is just the start
   * of a repeat of the last complete crypto message.
   */
  function currentCipher(): string | null {
    const live = state?.message.kind === 'crypto' ? state.message.cipherText : null;
    const done = completeCipher();
    if (done && (!live || done.startsWith(live))) return done;
    return live;
  }

  function maybePrompt(): void {
    const cipher = currentCipher();
    if (!cipher || dialogOpen || cipher === promptedFor || !state) return;
    // A misread copy (looping stream) fails the CRC: never prompt for it, only for intact ciphers.
    if (!isWellFormedCipher(cipher)) return;
    if (cipher !== completeCipher()) {
      // Still arriving: wait until the light has been quiet for a while.
      if (state.lastCharAt === null || lastFrameT - state.lastCharAt < CRYPTO_IDLE_MS) return;
    }
    promptedFor = cipher;
    void decryptFlow(cipher);
  }

  async function decryptFlow(cipher: string): Promise<void> {
    if (dialogOpen) return;
    dialogOpen = true;
    const mySeq = ++flowSeq;
    resultError = null;
    renderLive();
    try {
      let err: string | undefined;
      for (;;) {
        const pw = await askPassword(err);
        if (mySeq !== flowSeq) return;
        if (pw === null || pw === '') {
          resultError = null;
          return;
        }
        const r = await decryptFromText(cipher, pw);
        if (mySeq !== flowSeq) return;
        if (r.ok) {
          resultText = r.text;
          resultError = null;
          return;
        }
        if (r.error === 'transmission') {
          resultError = 'transmissionError';
          return;
        }
        err = t('receive.wrongPassword');
        resultError = 'wrongPassword';
      }
    } finally {
      if (mySeq === flowSeq) dialogOpen = false;
      renderLive();
    }
  }

  decryptBtn.addEventListener('click', () => {
    const c = currentCipher();
    if (c) void decryptFlow(c);
  });

  resetBtn.addEventListener('click', () => {
    flowSeq++; // ignore any in-flight decrypt result
    dialogOpen = false;
    seenChanges = 0;
    pipeline.reset();
    promptedFor = null;
    resultText = null;
    resultError = null;
    renderLive();
  });

  /** What Copy copies: the decrypted text, else an undecrypted message as canonical Morse (for the Decode tab), else the text. */
  function copyValue(): string {
    if (resultText !== null) return resultText;
    const cipher = currentCipher();
    if (cipher) return textToMorse(cipher);
    return shownText();
  }

  /** The live text, or the last complete message while a new one has not started yet. */
  function shownText(): string {
    return state ? displayText(state) : '';
  }

  copyBtn.addEventListener('click', () => {
    const text = copyValue();
    if (!text) return;
    void navigator.clipboard
      ?.writeText(text)
      .then(() => {
        toast.textContent = t('receive.copied');
        toast.classList.add('show');
        clearTimeout(toastTimer);
        toastTimer = setTimeout(() => toast.classList.remove('show'), 1800);
      })
      .catch(() => {});
  });

  // ---------- rendering
  function renderControls(): void {
    const running = capture !== null;
    startBtn.hidden = running;
    startBtn.disabled = starting;
    startBtn.textContent = starting ? t('receive.starting') : t('receive.start');
    stopBtn.hidden = !running;
    autoBtn.hidden = !running;
    stopBtn.textContent = t('receive.stop');
    autoBtn.textContent = t('receive.auto');
    camErr.textContent = cameraError ? t(cameraError as 'camera.unknown') : '';
  }

  function renderLive(): void {
    const level = state?.level ?? null;
    levelFill.style.width = `${Math.round(Math.min(1, Math.max(0, level ?? 0)) * 100)}%`;
    levelBar.setAttribute('aria-valuenow', String(level === null ? 0 : Math.round(level * 100) / 100));
    levelBar.setAttribute('aria-label', t('receive.level'));
    wpmEl.textContent = state?.wpm ? t('receive.wpm', { wpm: Math.round(state.wpm) }) : t('receive.wpmNone');
    const text = shownText();
    textEl.textContent = text || (capture ? t('receive.waiting') : '');
    textEl.classList.toggle('empty', !text);
    morseEl.textContent = state?.morse || state?.previous?.morse || '';
    morseLabel.hidden = !morseEl.textContent;
    const cipher = currentCipher();
    cryptoMsg.textContent = cipher ? t('receive.cryptoFound') : '';
    decryptBtn.hidden = !cipher;
    decryptBtn.disabled = dialogOpen;
    resultCard.hidden = resultText === null;
    resultBody.textContent = resultText ?? '';
    resultMsg.textContent =
      resultError === 'transmissionError' ? t('receive.transmissionError') : resultError === 'wrongPassword' && !dialogOpen ? t('receive.wrongPassword') : '';
    copyBtn.disabled = !copyValue();
  }

  function renderStatic(): void {
    hint.textContent = t('receive.hint');
    video.setAttribute('aria-label', t('receive.videoLabel'));
    levelLabel.textContent = t('receive.level');
    textTitle.textContent = t('receive.textLabel');
    morseLabel.textContent = t('receive.morseLabel');
    resetBtn.textContent = t('receive.reset');
    copyBtn.textContent = t('receive.copy');
    decryptBtn.textContent = t('receive.decrypt');
    resultTitle.textContent = t('receive.resultTitle');
    if (notice) noticeEl.textContent = t('receive.sourceChanged');
    renderControls();
    renderLive();
  }

  const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(drawOverlay) : null;
  ro?.observe(stage);
  video.addEventListener('loadedmetadata', drawOverlay);

  onLangChange(renderStatic);
  renderStatic();
  container.append(root);

  return {
    setActive(on: boolean): void {
      active = on;
      if (!on) stop();
    },
  };
}
