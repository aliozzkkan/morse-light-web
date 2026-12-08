import { SignalDecoder } from '../decode/signal-decoder';
import { classifyMorse } from '../message';
import type { Message } from '../message';
import { LightTracker } from '../track/light-tracker';
import type { Box, LightSource } from '../track/light-tracker';
import { SourceSelector } from '../track/source-selector';

/** A message that was ended by the next transmission's preamble. */
export type CompletedMessage = { text: string; morse: string; message: Message };

export type ReceiveState = {
  sources: LightSource[];
  selected: Box | null;
  selectedId: number | null;
  level: number | null;
  wpm: number | null;
  text: string;
  morse: string;
  message: Message;
  /** Incremented every time the followed source changed and the decoder was reset. */
  sourceChanges: number;
  /** Time (ms) of the last decoded character, or null. */
  lastCharAt: number | null;
  /**
   * The last complete message: what was decoded before the most recent preamble
   * (a looping GIF repeats the same message), or null.
   */
  previous: CompletedMessage | null;
};

/**
 * The plain text to show: the live text, except while it is still just the start of
 * the last complete message (a looping stream repeating it), when that message is shown.
 */
export function displayText(s: Pick<ReceiveState, 'text' | 'previous'>): string {
  const prev = s.previous?.text ?? '';
  if (prev && (s.text === '' || prev.startsWith(s.text))) return prev;
  return s.text;
}

/**
 * Pure frame-by-frame pipeline: tracker -> selector -> decoder -> message classification.
 * Every preamble starts a new message: noise decoded before it is dropped, and the
 * message it ends is kept as `previous`.
 */
export class ReceivePipeline {
  private readonly tracker = new LightTracker();
  private selector = new SourceSelector();
  private decoder = new SignalDecoder();
  private lastT = -Infinity;
  private lastId: number | null = null;
  private level: number | null = null;
  private wpm: number | null = null;
  private lastCharAt: number | null = null;
  private sourceChanges = 0;
  private tapped = false;
  private previous: CompletedMessage | null = null;

  constructor(private readonly onUpdate: (s: ReceiveState) => void) {}

  pushGrid(grid: Float32Array, tMs: number): void {
    // A new camera session restarts its clock; never feed time that goes backwards.
    if (tMs < this.lastT) this.fullReset();
    this.lastT = tMs;
    const sources = this.tracker.update(grid, tMs);
    const sel = this.selector.update(sources, grid, tMs);
    if (this.tapped) {
      this.tapped = false;
      this.resetDecoder();
      this.sourceChanges++;
      this.lastId = sel.selectedId;
    }
    if (sel.selectedId !== null && this.lastId !== null && sel.selectedId !== this.lastId) {
      // A genuine switch to another live light means a new sender. If the old
      // light simply vanished (message over), keep what was decoded.
      if (sources.some((s) => s.id === this.lastId)) {
        this.resetDecoder();
        this.sourceChanges++;
      }
    }
    if (sel.selectedId !== null) this.lastId = sel.selectedId;
    if (sel.brightness !== null) {
      for (const e of this.decoder.push(sel.brightness, tMs)) {
        if (e.type === 'level') this.level = e.value;
        else if (e.type === 'wpm') this.wpm = e.value;
        else if (e.type === 'char') this.lastCharAt = tMs;
        else if (e.type === 'preamble') this.startMessage();
      }
    } else {
      this.level = null;
    }
    this.emit(sources, sel.box, sel.selectedId);
  }

  selectAt(cx: number, cy: number): void {
    this.selector.selectAt(cx, cy);
    this.tapped = true;
  }

  clearManual(): void {
    this.selector.clearManual();
  }

  /** Clears everything: tracking, selection (incl. manual lock), decoder and text. */
  reset(): void {
    this.fullReset();
    this.emit([], null, null);
  }

  private fullReset(): void {
    this.tracker.reset();
    this.selector = new SourceSelector();
    this.resetDecoder();
    this.level = null;
    this.lastId = null;
    this.lastT = -Infinity;
    this.tapped = false;
    this.sourceChanges = 0;
  }

  private resetDecoder(): void {
    this.decoder.reset();
    this.wpm = null;
    this.lastCharAt = null;
    this.previous = null;
  }

  /** A preamble was seen: keep what was decoded so far as `previous`, start a new message. */
  private startMessage(): void {
    const morse = this.decoder.morse();
    if (morse !== '') this.previous = { text: this.decoder.text(), morse, message: classifyMorse(morse) };
    this.decoder.clearMessage();
    this.lastCharAt = null;
  }

  private emit(sources: LightSource[], selected: Box | null, selectedId: number | null): void {
    const morse = this.decoder.morse();
    const s: ReceiveState = {
      sources,
      selected,
      selectedId,
      level: this.level,
      wpm: this.wpm,
      text: this.decoder.text(),
      morse,
      message: classifyMorse(morse),
      sourceChanges: this.sourceChanges,
      lastCharAt: this.lastCharAt,
      previous: this.previous,
    };
    this.onUpdate(s);
  }
}
