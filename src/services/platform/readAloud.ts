import { registerPlugin } from '@capacitor/core';
import type { QueueEvent, QueuePlayer } from '@/services/audio/types';

interface ReadAloudPlugin {
  start(o: { items: { text: string; voiceId: number; lang: string }[]; index: number; rate: number; title: string }): Promise<void>;
  pause(): Promise<void>;
  resume(): Promise<void>;
  seek(o: { index: number }): Promise<void>;
  setRate(o: { rate: number }): Promise<void>;
  stop(): Promise<void>;
  getState(): Promise<{ state: QueueEvent['state']; index: number; total: number }>;
  addListener(event: 'state', cb: (e: QueueEvent) => void): Promise<unknown>;
}

/** Native side: android/app/src/main/java/com/readease/app/ReadAloudPlugin.java + ReadAloudService.java */
const Native = registerPlugin<ReadAloudPlugin>('ReadAloud');

/** Android: the foreground service reads the paragraphs, with the screen off or the app in the background. */
export const androidQueuePlayer: QueuePlayer = {
  start: (o) =>
    Native.start({
      ...o,
      items: o.items.map((i) => ({
        text: i.text,
        voiceId: i.voiceId !== null && i.voiceId !== '' && Number.isFinite(Number(i.voiceId)) ? Number(i.voiceId) : -1,
        lang: i.lang ?? '',
      })),
    }),
  pause: () => Native.pause(),
  resume: () => Native.resume(),
  seek: (index) => Native.seek({ index }),
  setRate: (rate) => Native.setRate({ rate }),
  stop: () => Native.stop(),
  getState: () => Native.getState(),
  onEvent: (cb) => {
    void Native.addListener('state', cb);
  },
};
