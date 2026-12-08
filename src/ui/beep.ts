const FREQ = 600;
const RAMP = 0.005;

export type Beeper = { set(on: boolean): void; close(): void };

/** Creates a beeper. Must be called from a user gesture so the AudioContext may start. */
export function createBeeper(): Beeper | null {
  const Ctor =
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  const ctx = new Ctor();
  void ctx.resume();
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.frequency.value = FREQ;
  gain.gain.value = 0;
  osc.connect(gain).connect(ctx.destination);
  osc.start();
  return {
    set(on) {
      const now = ctx.currentTime;
      gain.gain.cancelScheduledValues(now);
      gain.gain.setValueAtTime(gain.gain.value, now);
      gain.gain.linearRampToValueAtTime(on ? 0.3 : 0, now + RAMP);
    },
    close() {
      try {
        osc.stop();
      } catch {
        /* already stopped */
      }
      void ctx.close();
    },
  };
}
