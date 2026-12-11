import { detectScriptLang, sameLanguage } from './scriptLang';
import { SpeechCancelled, type TtsAdapter } from './types';

export type TtsState = 'idle' | 'playing' | 'paused' | 'error';

export interface TtsSnapshot {
  state: TtsState;
  index: number; // current paragraph index in the queue
  total: number;
  error?: string;
}

export interface Paragraph {
  text: string;
  /** opaque id the UI maps back to a block / page */
  ref: number;
}

type Listener = (s: TtsSnapshot) => void;

/**
 * Paragraph-queue playback controller. Pure logic on top of a TtsAdapter so it
 * is the same on web and native (and unit-testable with a fake adapter).
 */
export class TtsController {
  private queue: Paragraph[] = [];
  private index = 0;
  private state: TtsState = 'idle';
  private run = 0; // increments whenever playback is restarted
  private listeners = new Set<Listener>();
  private error?: string;
  rate = 1;
  voiceId: string | null = null;
  lang: string | null = null;

  constructor(private adapter: TtsAdapter) {}

  subscribe(l: Listener): () => void {
    this.listeners.add(l);
    l(this.snapshot());
    return () => this.listeners.delete(l);
  }

  snapshot(): TtsSnapshot {
    return { state: this.state, index: this.index, total: this.queue.length, error: this.error };
  }

  private emit() {
    const s = this.snapshot();
    this.listeners.forEach((l) => l(s));
  }

  get current(): Paragraph | undefined {
    return this.queue[this.index];
  }

  setQueue(queue: Paragraph[]) {
    this.queue = queue;
    this.index = Math.min(this.index, Math.max(0, queue.length - 1));
    this.emit();
  }

  /** Start reading the queue at a given paragraph. */
  async play(index = this.index, queue?: Paragraph[]): Promise<void> {
    if (queue) this.queue = queue;
    if (this.queue.length === 0) return;
    this.index = Math.max(0, Math.min(index, this.queue.length - 1));
    this.error = undefined;
    const my = ++this.run;
    this.state = 'playing';
    this.emit();
    await this.adapter.stop();
    void this.loop(my);
  }

  private async loop(my: number) {
    while (my === this.run && this.index < this.queue.length) {
      const p = this.queue[this.index];
      this.emit();
      // Text in an Indic script must not go to a voice for another language: switch to that language's voice.
      const script = detectScriptLang(p.text);
      const override = script && !sameLanguage(this.lang, script.lang) ? script : null;
      try {
        await this.adapter.speak(p.text, {
          rate: this.rate,
          voiceId: override ? null : this.voiceId,
          lang: override ? override.lang : this.lang,
        });
      } catch (e) {
        if (e instanceof SpeechCancelled || my !== this.run) return;
        this.state = 'error';
        this.error = override
          ? `Could not read this ${override.name} text aloud. Make sure a ${override.name} voice is installed in your device's text-to-speech settings. (${(e as Error).message})`
          : (e as Error).message;
        this.emit();
        return;
      }
      if (my !== this.run) return;
      if (this.index + 1 >= this.queue.length) {
        this.state = 'idle';
        this.run++;
        this.emit();
        return;
      }
      this.index++;
    }
  }

  async pause() {
    if (this.state !== 'playing') return;
    this.state = 'paused';
    if (this.adapter.canPause) {
      this.adapter.pause();
    } else {
      this.run++; // invalidate loop; resume() restarts the paragraph
      this.adapter.pause();
    }
    this.emit();
  }

  async resume() {
    if (this.state !== 'paused') return;
    if (this.adapter.canPause) {
      this.state = 'playing';
      this.adapter.resume();
      this.emit();
    } else {
      await this.play(this.index);
    }
  }

  async toggle() {
    if (this.state === 'playing') await this.pause();
    else if (this.state === 'paused') await this.resume();
    else await this.play(this.index);
  }

  async stop() {
    this.run++;
    this.state = 'idle';
    await this.adapter.stop();
    this.emit();
  }

  async next() {
    if (this.index + 1 >= this.queue.length) return this.stop();
    await this.jump(this.index + 1);
  }
  async previous() {
    await this.jump(Math.max(0, this.index - 1));
  }
  async repeat() {
    await this.jump(this.index);
  }

  private async jump(i: number) {
    const wasActive = this.state === 'playing' || this.state === 'paused';
    this.index = i;
    if (wasActive || this.state === 'idle') {
      if (this.state === 'idle') {
        this.emit();
        return;
      }
      await this.play(i);
    }
  }

  /** Change speed on the fly: restarts the paragraph if currently speaking. */
  async setRate(rate: number) {
    this.rate = Math.min(2, Math.max(0.5, rate));
    if (this.state === 'playing') await this.play(this.index);
    else this.emit();
  }

  async setVoice(voiceId: string | null, lang: string | null) {
    this.voiceId = voiceId;
    this.lang = lang;
    if (this.state === 'playing') await this.play(this.index);
  }
}
