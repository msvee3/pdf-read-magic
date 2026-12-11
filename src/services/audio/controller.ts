import { detectScriptLang, sameLanguage } from './scriptLang';
import { SpeechCancelled, type QueueEvent, type SpeakOptions, type TtsAdapter } from './types';

/** How far ahead native speech is queued, so reading survives the app's JavaScript being throttled in the background. */
const LOOKAHEAD_PARAGRAPHS = 15;
const LOOKAHEAD_CHARS = 12000;
/** Most paragraphs handed to the native service in one go (bounds the size of the bridge message). */
const NATIVE_WINDOW = 3000;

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
  /** Shown in the system playback notification (native queue player). */
  title = '';
  /** Native queue player: queue index of its first item, and how many items it was given. */
  private base = 0;
  private sent = 0;

  constructor(private adapter: TtsAdapter) {
    adapter.queuePlayer?.onEvent((e) => this.onNative(e));
  }

  /** Non-null on Android: the whole paragraph loop runs in a native service instead of in this class. */
  private get qp() {
    return this.adapter.queuePlayer;
  }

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
    if (this.qp) {
      await this.startNative(my);
      return;
    }
    await this.adapter.stop();
    void this.loop(my);
  }

  /** Hand the paragraphs (from the current one on) to the native service, which then reads them by itself. */
  private async startNative(my: number) {
    const qp = this.qp!;
    const slice = this.queue.slice(this.index, this.index + NATIVE_WINDOW);
    this.base = this.index;
    this.sent = slice.length;
    try {
      await qp.start({
        items: slice.map((p) => {
          const { voiceId, lang } = this.voiceFor(p.text);
          return { text: p.text, voiceId, lang };
        }),
        index: 0,
        rate: this.rate,
        title: this.title || 'ReadEase',
      });
    } catch (e) {
      if (my !== this.run) return;
      this.state = 'error';
      this.error = (e as Error).message;
      this.emit();
    }
  }

  /** Progress reported by the native service (also arrives while the app is in the background). */
  private onNative(e: QueueEvent) {
    if (this.state === 'idle' && e.state !== 'error') return; // we stopped it; late events are stale
    if (e.total !== this.sent) return; // from an earlier session
    const index = this.base + e.index;
    if (e.state === 'playing' || e.state === 'paused') {
      this.state = e.state;
      this.index = Math.min(index, this.queue.length - 1);
    } else if (e.state === 'idle') {
      this.state = 'idle';
      this.run++;
    } else {
      this.state = 'error';
      const text = this.queue[Math.min(index, this.queue.length - 1)]?.text ?? '';
      const { override } = this.voiceFor(text);
      this.error = override
        ? `Could not read this ${override.name} text aloud. Make sure a ${override.name} voice is installed in your device's text-to-speech settings. (${e.error ?? ''})`
        : (e.error ?? 'Text-to-speech failed.');
    }
    this.emit();
  }

  /** The app came back to the foreground: pick up wherever the native service has got to. */
  async refreshFromNative() {
    const qp = this.qp;
    if (!qp || this.state === 'idle') return;
    try {
      const s = await qp.getState();
      if (s.state === 'idle') {
        this.state = 'idle';
        this.run++;
      } else if (s.total === this.sent) {
        this.state = s.state === 'paused' ? 'paused' : 'playing';
        this.index = Math.min(this.base + s.index, this.queue.length - 1);
      }
      this.emit();
    } catch {
      /* plugin unavailable */
    }
  }

  /**
   * Voice/language for a paragraph. Text in an Indic script must not go to a voice for another language,
   * so it switches to that language's voice (`override` is set then).
   */
  private voiceFor(text: string) {
    const script = detectScriptLang(text);
    const override = script && !sameLanguage(this.lang, script.lang) ? script : null;
    return { override, voiceId: override ? null : this.voiceId, lang: override ? override.lang : this.lang };
  }

  /** The next few paragraphs, handed to engines that can queue ahead (see SpeakOptions.upcoming). */
  private lookahead(): NonNullable<SpeakOptions['upcoming']> {
    const out: NonNullable<SpeakOptions['upcoming']> = [];
    let chars = 0;
    for (let i = this.index + 1; i < this.queue.length && out.length < LOOKAHEAD_PARAGRAPHS; i++) {
      const text = this.queue[i].text;
      chars += text.length;
      if (out.length > 0 && chars > LOOKAHEAD_CHARS) break;
      const { voiceId, lang } = this.voiceFor(text);
      out.push({ text, voiceId, lang });
    }
    return out;
  }

  private async loop(my: number) {
    while (my === this.run && this.index < this.queue.length) {
      const p = this.queue[this.index];
      this.emit();
      const { override, voiceId, lang } = this.voiceFor(p.text);
      try {
        await this.adapter.speak(p.text, { rate: this.rate, voiceId, lang, upcoming: this.lookahead() });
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
    if (this.qp) {
      void this.qp.pause();
    } else if (this.adapter.canPause) {
      this.adapter.pause();
    } else {
      this.run++; // invalidate loop; resume() restarts the paragraph
      this.adapter.pause();
    }
    this.emit();
  }

  async resume() {
    if (this.state !== 'paused') return;
    if (this.qp) {
      this.state = 'playing';
      void this.qp.resume();
      this.emit();
    } else if (this.adapter.canPause) {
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
    if (this.qp) await this.qp.stop().catch(() => undefined);
    else await this.adapter.stop();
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
      const qp = this.qp;
      if (qp && i >= this.base && i < this.base + this.sent) {
        // Already inside the native list: just move its position.
        const wasPaused = this.state === 'paused';
        this.state = 'playing';
        this.emit();
        await qp.seek(i - this.base);
        if (wasPaused) await qp.resume();
        return;
      }
      await this.play(i);
    }
  }

  /** Change speed on the fly: restarts the paragraph if currently speaking. */
  async setRate(rate: number) {
    this.rate = Math.min(2, Math.max(0.5, rate));
    if (this.qp && (this.state === 'playing' || this.state === 'paused')) {
      await this.qp.setRate(this.rate);
      this.emit();
    } else if (this.state === 'playing') await this.play(this.index);
    else this.emit();
  }

  async setVoice(voiceId: string | null, lang: string | null) {
    this.voiceId = voiceId;
    this.lang = lang;
    if (this.state === 'playing') await this.play(this.index);
  }
}
