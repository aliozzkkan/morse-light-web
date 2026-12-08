import { GRID_H, GRID_W } from '../track/light-tracker';

export type CaptureErrorKind = 'insecure' | 'denied' | 'nocamera' | 'unknown';

export class CaptureError extends Error {
  constructor(
    readonly kind: CaptureErrorKind,
    message?: string,
  ) {
    super(message ?? kind);
    this.name = 'CaptureError';
  }
}

function classify(e: unknown): CaptureError {
  const name = (e as { name?: string } | null)?.name;
  const msg = e instanceof Error ? e.message : String(e);
  if (name === 'NotAllowedError' || name === 'SecurityError') return new CaptureError('denied', msg);
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return new CaptureError('nocamera', msg);
  return new CaptureError('unknown', msg);
}

type VideoWithRvfc = HTMLVideoElement & {
  requestVideoFrameCallback?: (cb: (now: number, meta: unknown) => void) => number;
  cancelVideoFrameCallback?: (id: number) => void;
};

/**
 * Opens the rear camera into `video` and reports an 80x60 luma grid (0..1) per frame.
 * Must be called from a user gesture on iOS.
 */
export async function startCapture(
  video: HTMLVideoElement,
  onGrid: (grid: Float32Array, tMs: number) => void,
  onEnded?: () => void,
): Promise<{ stop(): void }> {
  if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) throw new CaptureError('insecure');

  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: 'environment' }, frameRate: { ideal: 30 } },
      audio: false,
    });
  } catch (e) {
    throw classify(e);
  }

  const stopTracks = (): void => stream.getTracks().forEach((tr) => tr.stop());
  video.muted = true;
  video.playsInline = true;
  video.setAttribute('playsinline', '');
  video.srcObject = stream;
  try {
    await video.play();
  } catch (e) {
    stopTracks();
    video.srcObject = null;
    throw classify(e);
  }

  const canvas = document.createElement('canvas');
  canvas.width = GRID_W;
  canvas.height = GRID_H;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) {
    stopTracks();
    video.srcObject = null;
    throw new CaptureError('unknown', 'no 2d context');
  }
  const grid = new Float32Array(GRID_W * GRID_H);
  const v = video as VideoWithRvfc;
  let stopped = false;
  let handle = 0;
  stream.getTracks().forEach((tr) =>
    tr.addEventListener('ended', () => {
      if (!stopped) onEnded?.();
    }),
  );

  const frame = (tMs: number): void => {
    if (video.readyState >= 2) {
      ctx.drawImage(video, 0, 0, GRID_W, GRID_H);
      const px = ctx.getImageData(0, 0, GRID_W, GRID_H).data;
      for (let i = 0, j = 0; i < grid.length; i++, j += 4) {
        grid[i] = (0.2126 * px[j] + 0.7152 * px[j + 1] + 0.0722 * px[j + 2]) / 255;
      }
      onGrid(grid, tMs);
    }
  };

  const schedule = (): void => {
    if (stopped) return;
    if (v.requestVideoFrameCallback) {
      handle = v.requestVideoFrameCallback(() => {
        frame(performance.now()); // monotonic page clock, same base for every session
        schedule();
      });
    } else {
      handle = requestAnimationFrame(() => {
        frame(performance.now());
        schedule();
      });
    }
  };
  schedule();

  return {
    stop(): void {
      if (stopped) return;
      stopped = true;
      if (typeof v.requestVideoFrameCallback === 'function' && v.cancelVideoFrameCallback) v.cancelVideoFrameCallback(handle);
      else cancelAnimationFrame(handle);
      stopTracks();
      video.pause();
      video.srcObject = null;
    },
  };
}
