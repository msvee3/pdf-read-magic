import { describe, expect, it } from 'vitest';
import { buildBlocks, type PageInput } from './cleanText';
import { hasTamil, looksVisualOrder, marksLookMissing, visualToLogicalTamil } from './tamil';

/** Build a string from space separated hex code points, so the tests are independent of file encoding. */
const u = (hex: string) => String.fromCodePoint(...hex.trim().split(/\s+/).map((h) => parseInt(h, 16)));

/**
 * [name, text as pdf.js extracts it (visual order), correct Unicode text].
 * The "extracted" column was captured from a real PDF (Chromium, Nirmala UI) read with pdf.js.
 */
const WORDS: [string, string, string][] = [
  ['thiraikkathai (ai sign twice)', '0BA4 0BBF 0BC8 0BB0 0B95 0BCD 0B95 0BC8 0BA4', '0BA4 0BBF 0BB0 0BC8 0B95 0BCD 0B95 0BA4 0BC8'],
  ['ketkirathu (ee sign)', '0BC7 0B95 0B9F 0BCD 0B95 0BBF 0BB1 0BA4 0BC1', '0B95 0BC7 0B9F 0BCD 0B95 0BBF 0BB1 0BA4 0BC1'],
  ['periya (e sign)', '0BC6 0BAA 0BB0 0BBF 0BAF', '0BAA 0BC6 0BB0 0BBF 0BAF'],
  ['sowndar (two-part au)', '0BC6 0B9A 0BD7 0BA8 0BCD 0BA4 0BB0 0BCD', '0B9A 0BCC 0BA8 0BCD 0BA4 0BB0 0BCD'],
  ['kondu (two-part o)', '0BC6 0B95 0BBE 0BA3 0BCD 0B9F 0BC1', '0B95 0BCA 0BA3 0BCD 0B9F 0BC1'],
  ['koil (two-part oo)', '0BC7 0B95 0BBE 0BB5 0BBF 0BB2 0BCD', '0B95 0BCB 0BB5 0BBF 0BB2 0BCD'],
  ['chennai (sign goes before the last consonant of a cluster)', '0BC6 0B9A 0BA9 0BCD 0BC8 0BA9', '0B9A 0BC6 0BA9 0BCD 0BA9 0BC8'],
  ['ganesh (sign is not an orphan)', '0B95 0BC7 0BA3 0BB7 0BCD', '0B95 0BA3 0BC7 0BB7 0BCD'],
  ['kangal (no prefix signs)', '0B95 0BA3 0BCD 0B95 0BB3 0BCD', '0B95 0BA3 0BCD 0B95 0BB3 0BCD'],
];

describe('visualToLogicalTamil', () => {
  for (const [name, visual, logical] of WORDS) {
    it(`reorders ${name}`, () => {
      expect(visualToLogicalTamil(u(visual))).toBe(u(logical));
    });
  }

  it('reorders a whole sentence and leaves other text alone', () => {
    const visual = `${u(WORDS[2][1])} ${u(WORDS[1][1])}, Vijay 12.`;
    expect(visualToLogicalTamil(visual)).toBe(`${u(WORDS[2][2])} ${u(WORDS[1][2])}, Vijay 12.`);
  });

  it('leaves a sign without a following consonant alone', () => {
    expect(visualToLogicalTamil(u('0B95 0BC6'))).toBe(u('0B95 0BC6'));
  });

  it('returns non-Tamil text untouched', () => {
    expect(visualToLogicalTamil('Hello, world')).toBe('Hello, world');
  });
});

describe('looksVisualOrder', () => {
  it('detects visual order text', () => {
    expect(looksVisualOrder(WORDS.map((w) => u(w[1])))).toBe(true);
    expect(looksVisualOrder([u('0BC6 0BAA 0BB0 0BBF 0BAF')])).toBe(true);
  });

  it('does not touch correctly ordered text', () => {
    expect(looksVisualOrder(WORDS.map((w) => u(w[2])))).toBe(false);
  });

  it('ignores text without Tamil', () => {
    expect(looksVisualOrder(['Plain English', '12 34'])).toBe(false);
    expect(hasTamil('Plain English')).toBe(false);
    expect(hasTamil(u('0B95'))).toBe(true);
  });
});

describe('marksLookMissing', () => {
  // கத தக ... (ka/tha without the i-sign) vs the same text with the signs
  const bare = Array.from({ length: 60 }, () => u('0B95 0BA4 0BA4 0B95')); // 240 ka/tha
  const withSigns = Array.from({ length: 60 }, () => u('0B95 0BBF 0BA4 0BBF 0BA4 0B95'));

  it('flags a long text that has no கி / தி at all', () => {
    expect(marksLookMissing(bare)).toBe(true);
  });

  it('accepts normal text, and text that is too short to judge', () => {
    expect(marksLookMissing(withSigns)).toBe(false);
    expect(marksLookMissing(bare.slice(0, 5))).toBe(false);
    expect(marksLookMissing(['English only'])).toBe(false);
  });
});

describe('buildBlocks with Tamil', () => {
  const page = (source: 'text' | 'ocr', texts: string[]): PageInput => ({
    page: 1,
    source,
    height: 800,
    lines: texts.map((t, i) => ({ t, y: 100 + i * 20, s: 12, x: 50 })),
  });

  it('repairs visual order text layers', () => {
    const blocks = buildBlocks([page('text', [u(WORDS[2][1]) + ' ' + u(WORDS[3][1]) + '.'])]);
    expect(blocks[0].text).toBe(`${u(WORDS[2][2])} ${u(WORDS[3][2])}.`);
  });

  it('keeps correctly ordered text and OCR results as they are', () => {
    const logical = u(WORDS[2][2]) + ' ' + u(WORDS[3][2]) + '.';
    expect(buildBlocks([page('text', [logical])])[0].text).toBe(logical);
    expect(buildBlocks([page('ocr', [logical])])[0].text).toBe(logical);
  });
});
