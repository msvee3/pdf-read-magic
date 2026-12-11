import { beforeEach, describe, expect, it, vi } from 'vitest';

const speak = vi.fn();
const stop = vi.fn(async () => undefined);
vi.mock('@capacitor-community/text-to-speech', () => ({
  QueueStrategy: { Flush: 0, Add: 1 },
  TextToSpeech: { speak: (o: unknown) => speak(o), stop: () => stop(), getSupportedVoices: async () => ({ voices: [] }) },
}));

import { NativeTtsAdapter } from './nativeTts';

/** Each engine call settles when the test says the utterance was spoken. */
let finish: (() => void)[] = [];
beforeEach(() => {
  finish = [];
  speak.mockReset();
  stop.mockClear();
  speak.mockImplementation(() => new Promise<void>((resolve) => finish.push(resolve)));
});

const U = (text: string) => ({ text, voiceId: null, lang: 'en-US' });
const base = { rate: 1, voiceId: null, lang: 'en-US' };
const tick = () => new Promise((r) => setTimeout(r, 0));
const texts = () => speak.mock.calls.map((c) => (c[0] as { text: string }).text);
const strategies = () => speak.mock.calls.map((c) => (c[0] as { queueStrategy: number }).queueStrategy);

describe('NativeTtsAdapter look-ahead queue', () => {
  it('queues the current paragraph (flushing) and the upcoming ones (adding) in one go', async () => {
    const a = new NativeTtsAdapter();
    void a.speak('one.', { ...base, upcoming: [U('two.'), U('three.')] });
    await tick();
    expect(texts()).toEqual(['one.', 'two.', 'three.']);
    expect(strategies()).toEqual([0, 1, 1]);
  });

  it('reuses already queued speech for the next paragraph and only tops up the queue', async () => {
    const a = new NativeTtsAdapter();
    const first = a.speak('one.', { ...base, upcoming: [U('two.'), U('three.')] });
    await tick();
    finish[0](); // "one." spoken
    await first;

    const second = a.speak('two.', { ...base, upcoming: [U('three.'), U('four.')] });
    await tick();
    // nothing re-spoken, only "four." was added
    expect(texts()).toEqual(['one.', 'two.', 'three.', 'four.']);
    expect(strategies()).toEqual([0, 1, 1, 1]);
    finish[1]();
    await second;
  });

  it('keeps going when the engine already finished paragraphs while the app was in the background', async () => {
    const a = new NativeTtsAdapter();
    const first = a.speak('one.', { ...base, upcoming: [U('two.'), U('three.')] });
    await tick();
    finish[0](); finish[1](); finish[2](); // the engine spoke everything on its own
    await first;
    // when JavaScript wakes up it catches up instantly, without speaking anything again
    await a.speak('two.', { ...base, upcoming: [U('three.')] });
    await a.speak('three.', { ...base, upcoming: [] });
    expect(speak).toHaveBeenCalledTimes(3);
  });

  it('starts over when the next paragraph is not the queued one (user jumped)', async () => {
    const a = new NativeTtsAdapter();
    void a.speak('one.', { ...base, upcoming: [U('two.')] });
    await tick();
    void a.speak('five.', { ...base, upcoming: [U('six.')] });
    await tick();
    expect(texts()).toEqual(['one.', 'two.', 'five.', 'six.']);
    expect(strategies()).toEqual([0, 1, 0, 1]); // "five." flushes the old queue
  });

  it('starts over when the speed changed', async () => {
    const a = new NativeTtsAdapter();
    void a.speak('one.', { ...base, upcoming: [U('two.')] });
    await tick();
    void a.speak('two.', { ...base, rate: 1.5, upcoming: [] });
    await tick();
    expect(strategies()).toEqual([0, 1, 0]);
  });

  it('stop() forgets the queue', async () => {
    const a = new NativeTtsAdapter();
    void a.speak('one.', { ...base, upcoming: [U('two.')] });
    await tick();
    await a.stop();
    expect(stop).toHaveBeenCalled();
    void a.speak('two.', { ...base, upcoming: [] });
    await tick();
    expect(strategies().slice(-1)).toEqual([0]); // fresh flush, nothing reused
  });
});
