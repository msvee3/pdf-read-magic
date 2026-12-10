import { SpeechCancelled, type SpeakOptions, type TtsAdapter, type VoiceInfo } from './types';

/** Split long text into sentence-sized chunks (Chrome stops long utterances). */
export function chunkText(text: string, max = 220): string[] {
  const sentences = text.match(/[^.!?…]+[.!?…]+["'”’)]*\s*|[^.!?…]+$/g) ?? [text];
  const chunks: string[] = [];
  let cur = '';
  for (const s of sentences) {
    if ((cur + s).length > max && cur) {
      chunks.push(cur.trim());
      cur = '';
    }
    if (s.length > max) {
      // very long sentence without punctuation: split on spaces
      const words = s.split(' ');
      for (const w of words) {
        if ((cur + ' ' + w).length > max && cur) {
          chunks.push(cur.trim());
          cur = '';
        }
        cur += (cur ? ' ' : '') + w;
      }
    } else {
      cur += s;
    }
  }
  if (cur.trim()) chunks.push(cur.trim());
  return chunks;
}

export class WebTtsAdapter implements TtsAdapter {
  readonly kind = 'web' as const;
  readonly canPause = true;
  private token = 0;

  isSupported(): boolean {
    return typeof window !== 'undefined' && 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window;
  }

  async getVoices(): Promise<VoiceInfo[]> {
    if (!this.isSupported()) return [];
    const read = () =>
      speechSynthesis.getVoices().map((v) => ({
        id: v.voiceURI,
        name: v.name,
        lang: v.lang,
        local: v.localService,
      }));
    let voices = read();
    if (voices.length === 0) {
      await new Promise<void>((resolve) => {
        const done = () => {
          speechSynthesis.removeEventListener('voiceschanged', done);
          resolve();
        };
        speechSynthesis.addEventListener('voiceschanged', done);
        setTimeout(done, 1200);
      });
      voices = read();
    }
    return voices;
  }

  speak(text: string, opts: SpeakOptions): Promise<void> {
    const my = ++this.token;
    speechSynthesis.cancel();
    const chunks = chunkText(text);
    const voice = opts.voiceId ? speechSynthesis.getVoices().find((v) => v.voiceURI === opts.voiceId) : undefined;
    return new Promise<void>((resolve, reject) => {
      let i = 0;
      const next = () => {
        if (my !== this.token) return reject(new SpeechCancelled());
        if (i >= chunks.length) return resolve();
        const u = new SpeechSynthesisUtterance(chunks[i++]);
        u.rate = opts.rate;
        if (voice) {
          u.voice = voice;
          u.lang = voice.lang;
        } else if (opts.lang) u.lang = opts.lang;
        u.onend = next;
        u.onerror = (ev) => {
          if (my !== this.token || ev.error === 'canceled' || ev.error === 'interrupted') {
            reject(new SpeechCancelled());
          } else reject(new Error(`Speech error: ${ev.error}`));
        };
        speechSynthesis.speak(u);
      };
      next();
    });
  }

  pause() {
    speechSynthesis.pause();
  }
  resume() {
    speechSynthesis.resume();
  }
  async stop() {
    this.token++;
    speechSynthesis.cancel();
  }
}
