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
  /**
   * The paragraphs that follow this one. Engines that can queue ahead use them to keep speaking while the app
   * runs in the background and its JavaScript is throttled; other adapters ignore them.
   */
  upcoming?: { text: string; voiceId: string | null; lang: string | null }[];
}

export interface QueueItem {
  text: string;
  voiceId: string | null;
  lang: string | null;
}

/** State reported by a native queue player. `finished` is set when the last paragraph has been read. */
export interface QueueEvent {
  state: 'playing' | 'paused' | 'idle' | 'error';
  index: number;
  total: number;
  finished?: boolean;
  error?: string;
}

/**
 * A player that owns the whole paragraph loop natively (the Android foreground service). The web app hands over
 * the list once, and the player keeps reading, pausing and skipping without any help from JavaScript, so it is not
 * affected by the web view being throttled in the background. It reports progress through `onEvent`.
 */
export interface QueuePlayer {
  start(o: { items: QueueItem[]; index: number; rate: number; title: string }): Promise<void>;
  pause(): Promise<void>;
  resume(): Promise<void>;
  seek(index: number): Promise<void>;
  setRate(rate: number): Promise<void>;
  stop(): Promise<void>;
  getState(): Promise<{ state: QueueEvent['state']; index: number; total: number }>;
  onEvent(cb: (e: QueueEvent) => void): void;
}

/**
 * Platform specific speech engine. `speak` resolves when the utterance finished
 * naturally and rejects with `SpeechCancelled` when it was stopped/cancelled.
 */
export interface TtsAdapter {
  readonly kind: 'web' | 'native';
  /** When present, the controller delegates the whole queue to this player instead of looping in JavaScript. */
  readonly queuePlayer?: QueuePlayer;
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
