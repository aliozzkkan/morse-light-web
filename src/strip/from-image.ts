import type { Bitmap } from './bitmap';

const MAX_SIDE = 2000;
const SEEK_SECONDS = 0.1;
const VIDEO_TIMEOUT_MS = 8000;

function withTimeout<T>(p: Promise<T>, what: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${what} timed out`)), VIDEO_TIMEOUT_MS);
    p.then(
      (v) => {
        clearTimeout(timer);
        resolve(v);
      },
      (e) => {
        clearTimeout(timer);
        reject(e);
      },
    );
  });
}

type Ctx2D = OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D;

function scaledSize(w: number, h: number): { w: number; h: number } {
  const max = Math.max(w, h);
  if (max <= MAX_SIDE) return { w, h };
  const k = MAX_SIDE / max;
  return { w: Math.max(1, Math.round(w * k)), h: Math.max(1, Math.round(h * k)) };
}

function readPixels(source: CanvasImageSource, sw: number, sh: number): Bitmap {
  const { w, h } = scaledSize(sw, sh);
  let ctx: Ctx2D | null;
  if (typeof OffscreenCanvas !== 'undefined') {
    ctx = new OffscreenCanvas(w, h).getContext('2d', { willReadFrequently: true });
  } else {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    ctx = c.getContext('2d', { willReadFrequently: true });
  }
  if (!ctx) throw new Error('canvas unavailable');
  ctx.drawImage(source, 0, 0, w, h);
  const img = ctx.getImageData(0, 0, w, h);
  return { width: w, height: h, data: img.data };
}

/**
 * Resolves once the video has a decoded frame. iOS Safari often ignores `preload`
 * and fires nothing until playback, so the video is also played (muted, inline)
 * and paused again after the first frame.
 */
function firstFrame(video: HTMLVideoElement): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    let done = false;
    const finish = (): void => {
      if (done) return;
      done = true;
      video.pause();
      resolve();
    };
    video.onerror = () => reject(new Error('video load failed'));
    video.onloadeddata = finish; // desktop browsers: no playback needed
    if (typeof video.requestVideoFrameCallback === 'function') {
      video.requestVideoFrameCallback(() => finish());
    } else {
      video.addEventListener('playing', finish, { once: true });
      video.addEventListener('timeupdate', finish, { once: true });
    }
    video.play().catch(() => {}); // a refused play() still leaves loadeddata / the timeout
  });
}

async function frameFromVideo(file: Blob): Promise<Bitmap> {
  const url = URL.createObjectURL(file);
  const video = document.createElement('video');
  try {
    video.muted = true;
    video.defaultMuted = true;
    video.playsInline = true;
    video.setAttribute('muted', '');
    video.setAttribute('playsinline', '');
    video.preload = 'auto';
    // Attached but invisible: iOS does not load a detached video.
    Object.assign(video.style, {
      position: 'fixed',
      left: '0',
      top: '0',
      width: '1px',
      height: '1px',
      opacity: '0',
      pointerEvents: 'none',
    });
    document.body.append(video);
    video.src = url;
    await withTimeout(firstFrame(video), 'video load');
    const target = Math.min(SEEK_SECONDS, Number.isFinite(video.duration) ? video.duration / 2 : SEEK_SECONDS);
    if (Math.abs(video.currentTime - target) >= 0.001) {
      await withTimeout(
        new Promise<void>((resolve, reject) => {
          video.onerror = () => reject(new Error('video seek failed'));
          video.onseeked = () => resolve();
          video.currentTime = target;
        }),
        'video seek',
      );
    }
    if (!video.videoWidth || !video.videoHeight) throw new Error('video has no frame');
    return readPixels(video, video.videoWidth, video.videoHeight);
  } finally {
    video.pause();
    video.removeAttribute('src');
    video.load();
    video.remove();
    URL.revokeObjectURL(url);
  }
}

/**
 * Decodes an image (first frame of a GIF) or a video (frame at ~0.1 s) into RGBA
 * pixels, scaled down proportionally when the longer side exceeds 2000 px.
 * Throws an Error on anything it cannot read.
 */
export async function bitmapFromFile(file: Blob): Promise<Bitmap> {
  try {
    if (file.type.startsWith('video/')) return await frameFromVideo(file);
    const bmp = await createImageBitmap(file);
    try {
      return readPixels(bmp, bmp.width, bmp.height);
    } finally {
      bmp.close();
    }
  } catch (e) {
    throw e instanceof Error ? e : new Error(String(e));
  }
}
