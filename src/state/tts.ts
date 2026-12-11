import { create } from 'zustand';
import type { Block } from '@/types';
import { TtsController, type Paragraph, type TtsSnapshot } from '@/services/audio/controller';
import { getTtsAdapter, type VoiceInfo } from '@/services/audio';
import { ads } from '@/services/ads';
import { onMediaCommand, syncMedia } from '@/services/platform/mediaPlayback';
import { usePrefs } from './prefs';

export const ttsController = new TtsController(getTtsAdapter());

interface TtsStore {
  snap: TtsSnapshot;
  docId: string | null;
  title: string;
  /** block index + page for each queued paragraph (selection reads have ref -1) */
  refs: { blockIdx: number; page: number }[];
  voices: VoiceInfo[];
  supported: boolean;
  /** convenience: block currently being read, or null */
  currentBlock: number | null;
  currentPage: number | null;
  currentText: string;
  loadVoices: () => Promise<void>;
  readDocument: (docId: string, title: string, blocks: Block[], startBlock: number) => Promise<void>;
  readText: (text: string) => Promise<void>;
}

export const useTts = create<TtsStore>((set, get) => ({
  snap: ttsController.snapshot(),
  docId: null,
  title: '',
  refs: [],
  voices: [],
  supported: getTtsAdapter().isSupported(),
  currentBlock: null,
  currentPage: null,
  currentText: '',
  loadVoices: async () => {
    const voices = await getTtsAdapter().getVoices();
    set({ voices });
  },
  readDocument: async (docId, title, blocks, startBlock) => {
    const queue: Paragraph[] = blocks.filter((b) => b.text.trim()).map((b) => ({ text: b.text, ref: b.idx }));
    if (queue.length === 0) return;
    let start = queue.findIndex((p) => p.ref >= startBlock);
    if (start < 0) start = 0;
    const { tts } = usePrefs.getState();
    ttsController.rate = tts.rate;
    ttsController.voiceId = tts.voiceId;
    ttsController.lang = tts.lang;
    ttsController.title = title;
    set({
      docId,
      title,
      refs: queue.map((p) => ({ blockIdx: p.ref, page: blocks[p.ref]?.page ?? 1 })),
    });
    await ttsController.play(start, queue);
  },
  readText: async (text) => {
    const { tts } = usePrefs.getState();
    ttsController.rate = tts.rate;
    ttsController.voiceId = tts.voiceId;
    ttsController.lang = tts.lang;
    ttsController.title = 'Selected text';
    set({ docId: null, title: 'Selected text', refs: [{ blockIdx: -1, page: get().currentPage ?? 1 }] });
    await ttsController.play(0, [{ text, ref: -1 }]);
  },
}));

ttsController.subscribe((snap) => {
  const s = useTts.getState();
  const ref = s.refs[snap.index];
  const q = ttsController.current;
  useTts.setState({
    snap,
    currentBlock: snap.state === 'idle' ? null : ref && ref.blockIdx >= 0 ? ref.blockIdx : null,
    currentPage: snap.state === 'idle' ? null : (ref?.page ?? null),
    currentText: snap.state === 'idle' ? '' : (q?.text ?? ''),
  });
  ads.ctx.ttsActive = snap.state === 'playing' || snap.state === 'paused';
  // system media controls (notification / lock screen / headset), so reading continues in the background
  syncMedia(
    snap.state === 'playing' ? 'playing' : snap.state === 'paused' ? 'paused' : 'stopped',
    useTts.getState().title || 'ReadEase',
    q?.text ?? '',
  );
});

onMediaCommand((command) => {
  const state = ttsController.snapshot().state;
  if (command === 'stop') void ttsController.stop();
  else if (state === 'idle' || state === 'error') return;
  else if (command === 'play') void ttsController.resume();
  else if (command === 'pause') void ttsController.pause();
  else if (command === 'next') void ttsController.next();
  else if (command === 'previous') void ttsController.previous();
});

// Android: the foreground service reads in the background and keeps going on its own. A fresh start of the app has
// no queue to show for any speech left over from before, so clear it; when the app is brought back to the
// foreground, catch up with where the service has got to.
const queuePlayer = getTtsAdapter().queuePlayer;
if (queuePlayer) {
  void queuePlayer.stop().catch(() => undefined);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void ttsController.refreshFromNative();
  });
}
