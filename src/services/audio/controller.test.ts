import { describe, expect, it } from 'vitest';
import { TtsController } from './controller';
import { SpeechCancelled, type SpeakOptions, type TtsAdapter } from './types';

class FakeAdapter implements TtsAdapter {
  kind = 'web' as const;
  spoken: string[] = [];
  rates: number[] = [];
  private pending: { resolve: () => void; reject: (e: Error) => void } | null = null;
  constructor(public canPause = true) {}
  isSupported() { return true; }
  async getVoices() { return []; }
  speak(text: string, o: SpeakOptions) {
    this.spoken.push(text);
    this.rates.push(o.rate);
    return new Promise<void>((resolve, reject) => {
      this.pending = { resolve, reject };
    });
  }
  finish() { const p = this.pending; this.pending = null; p?.resolve(); }
  pause() {}
  resume() {}
  async stop() { const p = this.pending; this.pending = null; p?.reject(new SpeechCancelled()); }
}

const tick = () => new Promise((r) => setTimeout(r, 0));
const Q = ['one', 'two', 'three'].map((text, ref) => ({ text, ref }));

describe('TtsController', () => {
  it('plays paragraphs in order and ends idle', async () => {
    const a = new FakeAdapter();
    const c = new TtsController(a);
    const states: string[] = [];
    c.subscribe((s) => states.push(`${s.state}:${s.index}`));
    void c.play(0, Q);
    await tick();
    expect(a.spoken).toEqual(['one']);
    a.finish(); await tick();
    a.finish(); await tick();
    a.finish(); await tick();
    expect(a.spoken).toEqual(['one', 'two', 'three']);
    expect(c.snapshot().state).toBe('idle');
  });

  it('next / previous / repeat jump while playing', async () => {
    const a = new FakeAdapter();
    const c = new TtsController(a);
    void c.play(0, Q); await tick();
    await c.next(); await tick();
    expect(c.snapshot().index).toBe(1);
    await c.repeat(); await tick();
    await c.previous(); await tick();
    expect(c.snapshot().index).toBe(0);
    expect(a.spoken).toEqual(['one', 'two', 'two', 'one']);
  });

  it('applies speed within 0.5x-2x and restarts the paragraph', async () => {
    const a = new FakeAdapter();
    const c = new TtsController(a);
    void c.play(0, Q); await tick();
    await c.setRate(5); await tick();
    expect(c.rate).toBe(2);
    await c.setRate(0.1); await tick();
    expect(c.rate).toBe(0.5);
    expect(a.rates.slice(-1)[0]).toBe(0.5);
  });

  it('pause/resume on engines without pause restarts the paragraph', async () => {
    const a = new FakeAdapter(false);
    const c = new TtsController(a);
    void c.play(1, Q); await tick();
    await c.pause(); await tick();
    expect(c.snapshot().state).toBe('paused');
    await c.resume(); await tick();
    expect(a.spoken).toEqual(['two', 'two']);
    expect(c.snapshot().state).toBe('playing');
  });

  it('stop returns to idle', async () => {
    const a = new FakeAdapter();
    const c = new TtsController(a);
    void c.play(0, Q); await tick();
    await c.stop();
    expect(c.snapshot().state).toBe('idle');
  });
});
