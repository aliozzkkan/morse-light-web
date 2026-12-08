type Sentinel = { release(): Promise<void> };

/** Requests a screen wake lock; a no-op where unsupported. Returns a release function. */
export async function acquireWakeLock(): Promise<() => void> {
  const wl = (navigator as Navigator & { wakeLock?: { request(t: 'screen'): Promise<Sentinel> } }).wakeLock;
  if (!wl) return () => {};
  try {
    const s = await wl.request('screen');
    return () => {
      s.release().catch(() => {});
    };
  } catch {
    return () => {};
  }
}
