import { normalizeText } from '../morse/morse-text';
import { morseToSegments } from '../morse/timing';
import { buildMorseGif } from '../gif/export';
import { onLangChange, t } from './i18n';
import { MAX_CRYPTO, MAX_PLAIN, prepareOutgoing, validateOutgoing } from './outgoing';
import type { Mode } from './outgoing';
import { runLightOverlay } from './light-overlay';

const PREVIEW_DEBOUNCE_MS = 300;

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Partial<HTMLElementTagNameMap[K]> & { className?: string } = {},
): HTMLElementTagNameMap[K] {
  return Object.assign(document.createElement(tag), props);
}

/**
 * The prepared outgoing message for a given input. In crypto mode the encryption
 * (random salt/IV) happens once, here; preview, copy, GIF and light all use this
 * same Morse, and the click handlers can act synchronously (iOS keeps the user
 * gesture only until the first await).
 */
type Prepared = { text: string; mode: Mode; password: string; morse: string; estMs: (wpm: number) => number };

export function createSendTab(): HTMLElement {
  let mode: Mode = 'plain';
  let busy = false;
  let preview: Prepared | null = null;
  let previewSeq = 0;
  let previewTimer: ReturnType<typeof setTimeout> | undefined;
  let toastTimer: ReturnType<typeof setTimeout> | undefined;
  let statusKey: (() => string) | null = null;
  /** A built GIF waiting for the second click (share/download). */
  let gif: { file: File; morse: string; wpm: number } | null = null;
  const readyStatus = (): string => t('send.gifReady');

  const root = el('div', { className: 'send-tab' });

  // --- message
  const textLabel = el('label', { htmlFor: 'send-text' });
  const textArea = el('textarea', { id: 'send-text', rows: 3 });
  textArea.autocapitalize = 'off';
  textArea.spellcheck = false;

  // --- mode
  const modeGroup = el('div', { className: 'segmented' });
  modeGroup.setAttribute('role', 'group');
  const plainBtn = el('button', { type: 'button' });
  const cryptoBtn = el('button', { type: 'button' });
  modeGroup.append(plainBtn, cryptoBtn);

  // --- password
  const pwWrap = el('div', { className: 'field pw-field' });
  const pwLabel = el('label', { htmlFor: 'send-pw' });
  const pwRow = el('div', { className: 'row' });
  const pwInput = el('input', { id: 'send-pw', type: 'password' });
  pwInput.autocomplete = 'off';
  const pwToggle = el('button', { type: 'button', className: 'ghost' });
  pwRow.append(pwInput, pwToggle);
  pwWrap.append(pwLabel, pwRow);

  // --- speed and beep
  const wpmLabel = el('label', { htmlFor: 'send-wpm' });
  const wpmInput = el('input', { id: 'send-wpm', type: 'range', min: '5', max: '20', step: '1', value: '10' });
  const beepLabel = el('label', { className: 'check', htmlFor: 'send-beep' });
  const beepInput = el('input', { id: 'send-beep', type: 'checkbox' });
  const beepText = el('span');
  beepLabel.append(beepInput, beepText);

  // --- preview
  const previewTitle = el('h2', { className: 'sub' });
  const previewBox = el('div', { className: 'preview' });
  previewBox.setAttribute('aria-live', 'polite');
  const durationEl = el('p', { className: 'duration' });

  // --- messages
  const hintEl = el('p', { className: 'msg warn' });
  const issueEl = el('p', { className: 'msg error' });
  issueEl.setAttribute('role', 'alert');
  const statusEl = el('p', { className: 'msg' });
  statusEl.setAttribute('role', 'status');

  // --- actions
  const actions = el('div', { className: 'actions' });
  const lightBtn = el('button', { type: 'button', className: 'primary' });
  const gifBtn = el('button', { type: 'button' });
  const copyBtn = el('button', { type: 'button' });
  actions.append(lightBtn, gifBtn, copyBtn);
  // Second step of the GIF flow: share (synchronously, inside this click) or download.
  const gifRow = el('div', { className: 'actions two gif-ready' });
  const shareBtn = el('button', { type: 'button', className: 'primary' });
  const downloadBtn = el('button', { type: 'button' });
  gifRow.append(shareBtn, downloadBtn);

  const toast = el('div', { className: 'toast' });
  toast.setAttribute('role', 'status');

  root.append(
    textLabel, textArea, modeGroup, pwWrap, wpmLabel, wpmInput, beepLabel,
    previewTitle, previewBox, durationEl, hintEl, issueEl, actions, statusEl, gifRow, toast,
  );

  // ---------- state helpers
  const pw = (): string => pwInput.value;
  const needsPassword = (): boolean => mode === 'crypto' && pw() === '';
  /** Speed is always read from the slider at the moment it is needed. */
  const currentWpm = (): number => Number(wpmInput.value);

  /** The prepared message if it matches the current inputs, else null (still preparing / encrypting). */
  function fresh(): Prepared | null {
    const p = preview;
    if (!p || p.text !== textArea.value || p.mode !== mode) return null;
    if (mode === 'crypto' && p.password !== pw()) return null;
    return p;
  }

  function setStatus(fn: (() => string) | null): void {
    statusKey = fn;
    statusEl.textContent = fn ? fn() : '';
  }

  function showToast(msg: string): void {
    toast.textContent = msg;
    toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove('show'), 1800);
  }

  /** Computes why sending is blocked (null = fine) and the non-blocking hint. */
  function evaluate(): { block: string | null; hint: string } {
    const text = textArea.value;
    const v = validateOutgoing(text, mode);
    let block: string | null = null;
    let hint = '';
    if (!v.ok) {
      if (v.reason === 'empty') block = t('send.empty');
      else if (v.reason === 'tooLong') {
        block = mode === 'crypto' ? t('send.tooLongCrypto', { max: MAX_CRYPTO }) : t('send.tooLong', { max: MAX_PLAIN });
      } else block = t('send.unsupported', { chars: (v.dropped ?? []).join(' ') });
    } else if (mode === 'plain') {
      const { dropped } = normalizeText(text);
      if (dropped.length > 0) hint = t('send.dropped', { chars: dropped.join(' ') });
    }
    if (!block && needsPassword()) block = t('send.passwordRequired');
    return { block, hint };
  }

  function updateDuration(): void {
    const p = fresh();
    durationEl.textContent = p
      ? t('send.duration', { s: Math.max(1, Math.round(p.estMs(currentWpm()) / 1000)) })
      : '';
  }

  function renderStatic(): void {
    textLabel.textContent = t('send.textLabel');
    textArea.placeholder = t('send.textPlaceholder');
    modeGroup.setAttribute('aria-label', t('send.modeLabel'));
    plainBtn.textContent = t('send.modePlain');
    cryptoBtn.textContent = t('send.modeCrypto');
    pwLabel.textContent = t('send.passwordLabel');
    const shown = pwInput.type === 'text';
    pwToggle.textContent = shown ? '🙈' : '👁';
    pwToggle.setAttribute('aria-label', shown ? t('send.hidePassword') : t('send.showPassword'));
    wpmLabel.textContent = t('send.wpm', { wpm: currentWpm() });
    wpmInput.setAttribute('aria-label', t('send.wpmLabel'));
    beepText.textContent = t('send.beep');
    previewTitle.textContent = t('send.preview');
    lightBtn.textContent = t('send.lightBtn');
    gifBtn.textContent = t('send.gifBtn');
    copyBtn.textContent = t('send.copyBtn');
    shareBtn.textContent = t('send.gifShare');
    downloadBtn.textContent = t('send.gifDownload');
    if (statusKey) statusEl.textContent = statusKey();
    refresh();
  }

  function renderPreview(): void {
    const p = fresh();
    const pending = !p && mode === 'crypto' && evaluate().block === null;
    previewBox.textContent = p ? p.morse : pending ? t('send.encrypting') : t('send.previewEmpty');
    previewBox.classList.toggle('empty', !p);
    updateDuration();
  }

  function refresh(): void {
    plainBtn.setAttribute('aria-pressed', String(mode === 'plain'));
    cryptoBtn.setAttribute('aria-pressed', String(mode === 'crypto'));
    pwWrap.hidden = mode !== 'crypto';
    const { block, hint } = evaluate();
    const quiet = block === t('send.empty'); // don't nag on an untouched empty box
    issueEl.textContent = block && !quiet ? block : '';
    hintEl.textContent = !block && mode === 'crypto' ? t('send.cryptoLightHint') : hint;
    const p = fresh();
    const disabled = block !== null || busy || p === null;
    lightBtn.disabled = gifBtn.disabled = copyBtn.disabled = disabled;
    // A built GIF is only offered while it still matches the message and speed.
    if (gif && (!p || gif.morse !== p.morse || gif.wpm !== currentWpm())) {
      gif = null;
      if (statusKey === readyStatus) setStatus(null);
    }
    gifRow.hidden = gif === null;
    shareBtn.hidden = !gif || !canShareFile(gif.file);
    shareBtn.disabled = downloadBtn.disabled = busy;
    renderPreview();
  }

  function schedulePreview(): void {
    clearTimeout(previewTimer);
    const seq = ++previewSeq;
    const { block } = evaluate();
    if (block) {
      preview = null;
      refresh();
      return;
    }
    const input = { text: textArea.value, mode, password: mode === 'crypto' ? pw() : '' };
    const run = async (): Promise<void> => {
      try {
        const out = await prepareOutgoing(input.text, input.mode, input.password);
        if (seq !== previewSeq) return;
        preview = { ...input, ...out };
      } catch {
        if (seq !== previewSeq) return;
        preview = null;
        setStatus(() => t('send.failed'));
      }
      refresh();
    };
    if (mode === 'crypto') {
      setStatus(null);
      previewTimer = setTimeout(() => void run(), PREVIEW_DEBOUNCE_MS);
    } else {
      void run();
    }
  }

  function onInput(): void {
    refresh();
    schedulePreview();
  }

  // ---------- events
  textArea.addEventListener('input', onInput);
  pwInput.addEventListener('input', onInput);
  plainBtn.addEventListener('click', () => {
    mode = 'plain';
    onInput();
  });
  cryptoBtn.addEventListener('click', () => {
    mode = 'crypto';
    onInput();
  });
  pwToggle.addEventListener('click', () => {
    pwInput.type = pwInput.type === 'password' ? 'text' : 'password';
    renderStatic();
  });
  wpmInput.addEventListener('input', () => {
    wpmLabel.textContent = t('send.wpm', { wpm: currentWpm() });
    refresh();
  });

  // ---------- light send (synchronous: fullscreen and audio need the click gesture)
  lightBtn.addEventListener('click', () => {
    const p = fresh();
    if (!p || busy) return;
    setStatus(null);
    busy = true;
    refresh();
    runLightOverlay({
      wpm: currentWpm(),
      preamble: true,
      beep: beepInput.checked,
      getSegments: () => morseToSegments(p.morse),
    })
      .catch(() => setStatus(() => t('send.failed')))
      .finally(() => {
        busy = false;
        refresh();
      });
  });

  // ---------- gif: step 1 builds it, step 2 (a fresh click) shares or downloads it
  gifBtn.addEventListener('click', () => {
    const p = fresh();
    if (!p || busy) return;
    const wpm = currentWpm();
    gif = null;
    busy = true;
    setStatus(() => t('send.building'));
    refresh();
    // Let the "building" state paint before the synchronous encode.
    requestAnimationFrame(() =>
      setTimeout(() => {
        try {
          const bytes = buildMorseGif(p.morse, { wpm });
          gif = { file: new File([bytes as BlobPart], 'morse.gif', { type: 'image/gif' }), morse: p.morse, wpm };
          setStatus(readyStatus);
        } catch {
          setStatus(() => t('send.failed'));
        } finally {
          busy = false;
          refresh();
        }
        if (gif) (shareBtn.hidden ? downloadBtn : shareBtn).focus();
      }, 0),
    );
  });

  shareBtn.addEventListener('click', () => {
    const g = gif;
    if (!g) return;
    let shared: Promise<void>;
    try {
      shared = navigator.share({ files: [g.file] }); // synchronous: keeps the user activation
    } catch (e) {
      shared = Promise.reject(e);
    }
    shared.then(
      () => setStatus(null),
      (e: unknown) => {
        if ((e as { name?: string } | null)?.name === 'AbortError') return; // user cancelled
        // NotAllowedError (lost gesture) or anything else: fall back to a download.
        downloadFile(g.file);
        setStatus(() => t('send.shareFailed'));
      },
    );
  });

  downloadBtn.addEventListener('click', () => {
    if (gif) downloadFile(gif.file);
  });

  // ---------- copy (writeText is called synchronously inside the click)
  copyBtn.addEventListener('click', () => {
    const p = fresh();
    if (!p) return;
    setStatus(null);
    void copyText(p.morse).then((ok) => {
      if (ok) showToast(t('send.copied'));
      else setStatus(() => t('send.copyFailed'));
    });
  });

  onLangChange(renderStatic);
  renderStatic();
  schedulePreview();
  return root;
}

function canShareFile(file: File): boolean {
  try {
    return typeof navigator.share === 'function' && navigator.canShare?.({ files: [file] }) === true;
  } catch {
    return false;
  }
}

function downloadFile(file: File): void {
  const url = URL.createObjectURL(file);
  const a = el('a', { href: url, download: file.name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** Starts the copy synchronously (call it directly in a click handler). */
function copyText(text: string): Promise<boolean> {
  if (navigator.clipboard?.writeText) {
    return navigator.clipboard.writeText(text).then(
      () => true,
      () => execCopy(text),
    );
  }
  return Promise.resolve(execCopy(text));
}

function execCopy(text: string): boolean {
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
  return ok;
}
