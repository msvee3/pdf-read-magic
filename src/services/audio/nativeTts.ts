import { TextToSpeech, QueueStrategy } from '@capacitor-community/text-to-speech';
import { isAndroid } from '../platform/platform';
import { androidQueuePlayer } from '../platform/readAloud';
import { SpeechCancelled, type QueuePlayer, type SpeakOptions, type TtsAdapter, type VoiceInfo } from './types';
import { chunkText } from './webTts';

type Utterance = { text: string; voiceId: string | null; lang: string | null };

/** A paragraph that is already queued in the speech engine. `done` settles when it has been spoken. */
interface Queued {
  key: string;
  done: Promise<void>;
}

/**
 * Native (Android TextToSpeech / iOS AVSpeechSynthesizer) adapter.
 * The audio session category is "playback" so speech continues with the screen
 * locked on iOS (UIBackgroundModes=audio). The native engines expose no
 * pause primitive, so pause() stops the current utterance and resume() restarts
 * it from the beginning of the paragraph (handled by the controller).
 *
 * While the app is in the background Android throttles the web view, so JavaScript may not get to start the
 * next paragraph on time. To keep reading, the paragraphs that follow the current one are queued in the engine
 * up front (QUEUE_ADD); `speak()` for those paragraphs then just waits for the already queued speech.
 */
export class NativeTtsAdapter implements TtsAdapter {
  readonly kind = 'native' as const;
  readonly canPause = false;
  /** Android reads paragraphs in a native foreground service; iOS keeps the JavaScript loop below. */
  readonly queuePlayer: QueuePlayer | undefined = isAndroid() ? androidQueuePlayer : undefined;
  private token = 0;
  private voices: VoiceInfo[] = [];
  private pending: Queued[] = [];

  isSupported() {
    return true;
  }

  async getVoices(): Promise<VoiceInfo[]> {
    try {
      const { voices } = await TextToSpeech.getSupportedVoices();
      this.voices = voices.map((v, i) => ({ id: String(i), name: v.name, lang: v.lang, local: v.localService }));
    } catch {
      this.voices = [];
    }
    return this.voices;
  }

  private key(u: Utterance, rate: number) {
    return `${rate}|${u.voiceId ?? ''}|${u.lang ?? ''}|${u.text}`;
  }

  /** Hand a paragraph to the engine. The first chunk may flush whatever the engine was still saying. */
  private enqueue(u: Utterance, rate: number, flush: boolean): Queued {
    const voiceIdx = u.voiceId !== null && u.voiceId !== '' ? Number(u.voiceId) : undefined;
    const lang = u.lang ?? (voiceIdx !== undefined ? this.voices[voiceIdx]?.lang : undefined) ?? 'en-US';
    const calls = chunkText(u.text, 1500).map((chunk, n) =>
      TextToSpeech.speak({
        text: chunk,
        lang,
        rate,
        pitch: 1,
        volume: 1,
        voice: Number.isFinite(voiceIdx) ? voiceIdx : undefined,
        category: 'playback',
        queueStrategy: flush && n === 0 ? QueueStrategy.Flush : QueueStrategy.Add,
      }),
    );
    const done = Promise.all(calls).then(() => undefined);
    done.catch(() => undefined); // a queued paragraph may fail before anybody awaits it; surfaced when its turn comes
    return { key: this.key(u, rate), done };
  }

  async speak(text: string, opts: SpeakOptions): Promise<void> {
    const my = ++this.token;
    const head: Utterance = { text, voiceId: opts.voiceId, lang: opts.lang };
    const ahead = opts.upcoming ?? [];

    // The paragraphs queued earlier must be exactly the ones coming next, otherwise start over.
    let current: Queued | undefined;
    const reusable =
      this.pending.length > 0 &&
      this.pending[0].key === this.key(head, opts.rate) &&
      this.pending.slice(1).every((q, i) => ahead[i] !== undefined && q.key === this.key(ahead[i], opts.rate));
    if (reusable) {
      current = this.pending.shift();
    } else {
      this.pending = [];
      current = this.enqueue(head, opts.rate, true);
    }
    for (let i = this.pending.length; i < ahead.length; i++) this.pending.push(this.enqueue(ahead[i], opts.rate, false));

    try {
      await current!.done;
    } catch (e) {
      if (my !== this.token) throw new SpeechCancelled();
      throw e;
    }
    if (my !== this.token) throw new SpeechCancelled();
  }

  pause() {
    this.token++;
    this.pending = [];
    void TextToSpeech.stop();
  }
  resume() {
    /* controller restarts the paragraph */
  }
  async stop() {
    this.token++;
    this.pending = [];
    try {
      await TextToSpeech.stop();
    } catch {
      /* nothing playing */
    }
  }
}
