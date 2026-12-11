import { describe, expect, it } from 'vitest';
import { TtsController } from './controller';
import type { QueueEvent, QueueItem, QueuePlayer, TtsAdapter } from './types';

/** Stands in for the Android foreground service: records calls, lets the test push progress events. */
class FakePlayer implements QueuePlayer {
  calls: string[] = [];
  items: QueueItem[] = [];
  private cb: (e: QueueEvent) => void = () => undefined;
  async start(o: { items: QueueItem[]; index: number; rate: number; title: string }) {
    this.items = o.items;
    this.calls.push(`start:${o.index}:${o.rate}:${o.title}:${o.items.length}`);
  }
  async pause() { this.calls.push('pause'); }
  async resume() { this.calls.push('resume'); }
  async seek(i: number) { this.calls.push(`seek:${i}`); }
  async setRate(r: number) { this.calls.push(`rate:${r}`); }
  async stop() { this.calls.push('stop'); }
  async getState() { return { state: 'playing' as const, index: 2, total: this.items.length }; }
  onEvent(cb: (e: QueueEvent) => void) { this.cb = cb; }
  emit(e: QueueEvent) { this.cb(e); }
}

function adapterWith(queuePlayer: QueuePlayer): TtsAdapter {
  return {
    kind: 'native',
    queuePlayer,
    canPause: false,
    isSupported: () => true,
    getVoices: async () => [],
    speak: async () => { throw new Error('the JavaScript loop must not be used'); },
    pause() {},
    resume() {},
    stop: async () => {},
  };
}

const Q = ['one', 'two', 'three', 'four'].map((text, ref) => ({ text, ref }));

describe('TtsController with a native queue player', () => {
  it('hands the paragraphs over once, from the chosen start', async () => {
    const p = new FakePlayer();
    const c = new TtsController(adapterWith(p));
    c.title = 'My book';
    c.rate = 1.25;
    await c.play(1, Q);
    expect(p.calls).toEqual(['start:0:1.25:My book:3']);
    expect(p.items.map((i) => i.text)).toEqual(['two', 'three', 'four']);
    expect(c.snapshot()).toMatchObject({ state: 'playing', index: 1 });
  });

  it('follows progress reported by the service, offset by where the list started', async () => {
    const p = new FakePlayer();
    const c = new TtsController(adapterWith(p));
    await c.play(1, Q);
    p.emit({ state: 'playing', index: 2, total: 3 });
    expect(c.snapshot().index).toBe(3);
    p.emit({ state: 'idle', index: 2, total: 3, finished: true });
    expect(c.snapshot().state).toBe('idle');
  });

  it('ignores events from an older session', async () => {
    const p = new FakePlayer();
    const c = new TtsController(adapterWith(p));
    await c.play(0, Q);
    p.emit({ state: 'playing', index: 1, total: 99 });
    expect(c.snapshot().index).toBe(0);
  });

  it('pause, resume, stop and speed go to the service', async () => {
    const p = new FakePlayer();
    const c = new TtsController(adapterWith(p));
    await c.play(0, Q);
    await c.pause();
    expect(c.snapshot().state).toBe('paused');
    await c.resume();
    expect(c.snapshot().state).toBe('playing');
    await c.setRate(1.5);
    await c.stop();
    expect(p.calls).toEqual(['start:0:1:ReadEase:4', 'pause', 'resume', 'rate:1.5', 'stop']);
    expect(c.snapshot().state).toBe('idle');
  });

  it('next / previous seek inside the list instead of restarting it', async () => {
    const p = new FakePlayer();
    const c = new TtsController(adapterWith(p));
    await c.play(1, Q);
    await c.next();
    expect(c.snapshot().index).toBe(2);
    await c.previous();
    await c.previous();
    expect(p.calls.slice(1)).toEqual(['seek:1', 'seek:0', 'start:0:1:ReadEase:4']);
  });

  it('reports a service error', async () => {
    const p = new FakePlayer();
    const c = new TtsController(adapterWith(p));
    await c.play(0, Q);
    p.emit({ state: 'error', index: 0, total: 4, error: 'No voice' });
    expect(c.snapshot()).toMatchObject({ state: 'error', error: 'No voice' });
  });

  it('catches up with the service when the app returns to the foreground', async () => {
    const p = new FakePlayer();
    const c = new TtsController(adapterWith(p));
    await c.play(0, Q);
    await c.refreshFromNative();
    expect(c.snapshot()).toMatchObject({ state: 'playing', index: 2 });
  });
});
