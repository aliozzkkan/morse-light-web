import type { Segment } from '../morse/timing';
import { playSegments } from '../send/player';
import type { PlayHandle } from '../send/player';
import { createBeeper } from './beep';
import { t } from './i18n';
import { acquireWakeLock } from './wakelock';
import { setActivity } from './activity';

export type LightOverlayOptions = {
  wpm: number;
  preamble: boolean;
  beep: boolean;
  /** Resolved after the overlay is up (so the click gesture is kept); may be async. */
  getSegments: () => Segment[] | Promise<Segment[]>;
};

/**
 * Shows the fullscreen light overlay and plays the segments. Must be called
 * synchronously inside a user gesture (fullscreen, audio). Resolves when playback
 * ends or the user stops it (tap, Esc, Enter, Space, leaving fullscreen); rejects if
 * `getSegments` fails. The overlay, beep and wake lock are always cleaned up.
 */
export async function runLightOverlay(opts: LightOverlayOptions): Promise<void> {
  const overlay = document.createElement('div');
  overlay.className = 'light-overlay';
  overlay.setAttribute('role', 'button');
  overlay.setAttribute('aria-label', t('send.overlayLabel'));
  overlay.tabIndex = 0;
  const hint = document.createElement('span');
  hint.className = 'overlay-hint';
  hint.textContent = t('send.overlayHint');
  overlay.append(hint);
  document.body.append(overlay);
  setActivity('sending', true);
  // Must run inside the click gesture, before any await.
  const beeper = opts.beep ? createBeeper() : null;
  if (overlay.requestFullscreen) overlay.requestFullscreen().catch(() => {});
  overlay.focus();

  let handle: PlayHandle | null = null;
  let stopped = false;
  let release: () => void = () => {};
  const cleanup = (): void => {
    if (stopped) return;
    stopped = true;
    handle?.stop();
    beeper?.set(false);
    beeper?.close();
    release();
    document.removeEventListener('keydown', onKey, true);
    document.removeEventListener('fullscreenchange', onFs);
    if (document.fullscreenElement === overlay) void document.exitFullscreen().catch(() => {});
    overlay.remove();
    setActivity('sending', false);
  };
  const onKey = (e: KeyboardEvent): void => {
    if (e.repeat) return; // a held key from the click that opened the overlay
    if (e.key === 'Escape' || e.key === 'Enter' || e.key === ' ' || e.key === 'Spacebar') {
      e.preventDefault();
      cleanup();
    }
  };
  const onFs = (): void => {
    if (!document.fullscreenElement) cleanup();
  };
  overlay.addEventListener('click', cleanup);
  document.addEventListener('keydown', onKey, true);
  document.addEventListener('fullscreenchange', onFs);

  try {
    const segments = await opts.getSegments();
    if (stopped) return;
    release = await acquireWakeLock();
    if (stopped) {
      release();
      return;
    }
    handle = playSegments(segments, {
      wpm: opts.wpm,
      preamble: opts.preamble,
      onChange: (on) => {
        overlay.classList.toggle('on', on);
        beeper?.set(on);
      },
    });
    hint.classList.add('fade');
    await handle.done;
  } finally {
    cleanup();
  }
}
