/**
 * Tracks whether the app is busy sending (light overlay) or receiving (camera on),
 * so things like the update banner never reload the page in the middle of it.
 */
const active = new Set<string>();
const listeners = new Set<() => void>();

export function setActivity(name: 'sending' | 'receiving', on: boolean): void {
  const had = active.has(name);
  if (on) active.add(name);
  else active.delete(name);
  if (had !== on) listeners.forEach((fn) => fn());
}

export function isBusy(): boolean {
  return active.size > 0;
}

/** Subscribe to busy changes; returns an unsubscribe function. */
export function onActivityChange(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
