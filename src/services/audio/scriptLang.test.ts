import { describe, expect, it } from 'vitest';
import { detectScriptLang, sameLanguage } from './scriptLang';

const u = (hex: string) => String.fromCodePoint(...hex.trim().split(/\s+/).map((h) => parseInt(h, 16)));

describe('detectScriptLang', () => {
  it('recognises Tamil, also with Latin words mixed in', () => {
    const periya = u('0BAA 0BC6 0BB0 0BBF 0BAF');
    expect(detectScriptLang(periya)?.lang).toBe('ta-IN');
    expect(detectScriptLang(`${periya} ${periya} ${periya} (Vijay)`)?.lang).toBe('ta-IN');
  });

  it('recognises Devanagari', () => {
    expect(detectScriptLang(u('0928 092E 0938 094D 0924 0947'))?.lang).toBe('hi-IN');
  });

  it('leaves Latin text and numbers to the chosen voice', () => {
    expect(detectScriptLang('The quick brown fox')).toBeNull();
    expect(detectScriptLang('1234 5678')).toBeNull();
    expect(detectScriptLang('')).toBeNull();
  });

  it('does not switch voice for one stray Tamil word in a long English paragraph', () => {
    expect(detectScriptLang(`${u('0BAA 0BC6 0BB0 0BBF 0BAF')} is a word inside a much longer English sentence that goes on`)).toBeNull();
  });
});

describe('sameLanguage', () => {
  it('compares the primary language subtag', () => {
    expect(sameLanguage('ta-IN', 'ta-IN')).toBe(true);
    expect(sameLanguage('ta_LK', 'ta-IN')).toBe(true);
    expect(sameLanguage('en-US', 'ta-IN')).toBe(false);
    expect(sameLanguage(null, 'ta-IN')).toBe(false);
  });
});
