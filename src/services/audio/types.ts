export interface VoiceInfo {
  id: string;
  name: string;
  lang: string;
  local: boolean;
}

export interface SpeakOptions {
  rate: number; // 0.5 .. 2
  voiceId: string | null;
  lang: string | null;
}

/**
 * Platform specific speech engine. `speak` resolves when the utterance finished
 * naturally and rejects with `SpeechCancelled` when it was stopped/cancelled.
 */
export interface TtsAdapter {
  readonly kind: 'web' | 'native';
  /** true when pause() is truly supported by the engine */
  readonly canPause: boolean;
  isSupported(): boolean;
  getVoices(): Promise<VoiceInfo[]>;
  speak(text: string, opts: SpeakOptions): Promise<void>;
  pause(): void;
  resume(): void;
  stop(): Promise<void>;
}

export class SpeechCancelled extends Error {
  constructor() {
    super('speech cancelled');
    this.name = 'SpeechCancelled';
  }
}
