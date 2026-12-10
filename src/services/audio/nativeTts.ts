import { TextToSpeech, QueueStrategy } from '@capacitor-community/text-to-speech';
import { SpeechCancelled, type SpeakOptions, type TtsAdapter, type VoiceInfo } from './types';
import { chunkText } from './webTts';

/**
 * Native (Android TextToSpeech / iOS AVSpeechSynthesizer) adapter.
 * The audio session category is "playback" so speech continues with the
 * screen locked on iOS (UIBackgroundModes=audio). The native engines expose no
 * pause primitive, so pause() stops the current utterance and resume() restarts
 * it from the beginning of the paragraph (handled by the controller).
 */
export class NativeTtsAdapter implements TtsAdapter {
  readonly kind = 'native' as const;
  readonly canPause = false;
  private token = 0;
  private voices: VoiceInfo[] = [];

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

  async speak(text: string, opts: SpeakOptions): Promise<void> {
    const my = ++this.token;
    const voiceIdx = opts.voiceId !== null && opts.voiceId !== '' ? Number(opts.voiceId) : undefined;
    const lang = opts.lang ?? (voiceIdx !== undefined ? this.voices[voiceIdx]?.lang : undefined) ?? 'en-US';
    for (const chunk of chunkText(text, 1500)) {
      if (my !== this.token) throw new SpeechCancelled();
      try {
        await TextToSpeech.speak({
          text: chunk,
          lang,
          rate: opts.rate,
          pitch: 1,
          volume: 1,
          voice: Number.isFinite(voiceIdx) ? voiceIdx : undefined,
          category: 'playback',
          queueStrategy: QueueStrategy.Flush,
        });
      } catch (e) {
        if (my !== this.token) throw new SpeechCancelled();
        throw e;
      }
      if (my !== this.token) throw new SpeechCancelled();
    }
  }

  pause() {
    this.token++;
    void TextToSpeech.stop();
  }
  resume() {
    /* controller restarts the paragraph */
  }
  async stop() {
    this.token++;
    try {
      await TextToSpeech.stop();
    } catch {
      /* nothing playing */
    }
  }
}
