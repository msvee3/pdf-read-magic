import { describe, expect, it } from 'vitest';
import { buildBlocks, extractChapters, ocrTextToLines, type PageInput } from './cleanText';

const L = (t: string, y: number, s = 12, x = 50, gap?: boolean) => ({ t, y, s, x, gap });

function page(n: number, lines: ReturnType<typeof L>[]): PageInput {
  return { page: n, source: 'text', height: 800, lines };
}

describe('buildBlocks', () => {
  it('detects headings, paragraphs and joins wrapped lines', () => {
    const blocks = buildBlocks([
      page(1, [
        L('The Big Title', 100, 28),
        L('Chapter overview text that wraps over', 160),
        L('two lines and ends here.', 175),
        L('A second paragraph starts after a gap.', 215),
      ]),
    ]);
    expect(blocks.map((b) => b.type)).toEqual(['h1', 'p', 'p']);
    expect(blocks[1].text).toBe('Chapter overview text that wraps over two lines and ends here.');
  });

  it('de-hyphenates words broken across lines', () => {
    const blocks = buildBlocks([page(1, [L('This is an infor-', 100), L('mation block.', 114)])]);
    expect(blocks[0].text).toBe('This is an information block.');
  });

  it('keeps lists as separate items', () => {
    const blocks = buildBlocks([
      page(1, [L('Shopping list:', 100), L('• apples', 130), L('• pears', 146), L('1. first step', 180), L('2. second step', 196)]),
    ]);
    const types = blocks.map((b) => b.type);
    expect(types).toEqual(['p', 'li', 'li', 'li', 'li']);
    expect(blocks[1].text).toBe('apples');
    expect(blocks[3].text).toBe('1. first step');
  });

  it('continues a paragraph across a page break when unfinished', () => {
    const blocks = buildBlocks([
      page(1, [L('This sentence does not end on the first', 700), L('page of the book', 714)]),
      page(2, [L('and keeps going here.', 60)]),
    ]);
    expect(blocks).toHaveLength(1);
    expect(blocks[0].page).toBe(1);
    expect(blocks[0].text).toContain('keeps going here.');
  });

  it('removes repeated headers/footers only when confident', () => {
    const mk = (n: number) =>
      page(n, [L('My Book Title', 30, 9), L(`Body text of page ${n}. It is long enough.`, 300), L(String(n), 770, 9)]);
    const withEdges = buildBlocks([1, 2, 3, 4, 5].map(mk));
    expect(withEdges.some((b) => b.text.includes('My Book Title'))).toBe(false);
    expect(withEdges.some((b) => b.text === '3')).toBe(false);
    expect(withEdges).toHaveLength(5);

    // only 2 pages: not confident -> keep everything
    const short = buildBlocks([1, 2].map(mk));
    expect(short.some((b) => b.text.includes('My Book Title'))).toBe(true);
  });

  it('does not mistake numbered chapter headings for running headers', () => {
    const mk = (n: number) =>
      page(n, [L('Running Title', 30, 9), L(`Chapter ${n}: A new start`, 100, 18), L(`Body of page ${n} goes on and on.`, 150), L(`${n}`, 770, 9)]);
    const blocks = buildBlocks([1, 2, 3, 4, 5].map(mk));
    expect(blocks.filter((b) => b.type !== 'p').map((b) => b.text)).toEqual([1, 2, 3, 4, 5].map((n) => `Chapter ${n}: A new start`));
    expect(blocks.some((b) => b.text === 'Running Title')).toBe(false);
  });

  it('removes "Title  12" style headers whose page number changes', () => {
    const mk = (n: number) => page(n, [L(`Annual Report ${n + 10}`, 30, 9), L(`Content of page ${n} sentence one.`, 300)]);
    const blocks = buildBlocks([1, 2, 3, 4].map(mk));
    expect(blocks.some((b) => b.text.includes('Annual Report'))).toBe(false);
  });

  it('creates chapters from headings', () => {
    const blocks = buildBlocks([
      page(1, [L('Part One', 100, 30), L('Some text here.', 150)]),
      page(2, [L('Chapter 2', 100, 22), L('More text here.', 150)]),
    ]);
    const ch = extractChapters(blocks);
    expect(ch.map((c) => c.title)).toEqual(['Part One', 'Chapter 2']);
    expect(ch[1].page).toBe(2);
  });

  it('sanitises control and bidi characters', () => {
    const blocks = buildBlocks([page(1, [L('Hel‮lo\u0000 wor​ld', 100)])]);
    expect(blocks[0].text).toBe('Hello world');
  });

  it('handles OCR lines with paragraph gaps', () => {
    const lines = ocrTextToLines('First para line one\nline two.\n\nSecond para.');
    const blocks = buildBlocks([{ page: 1, source: 'ocr', height: 800, lines }]);
    expect(blocks.map((b) => b.text)).toEqual(['First para line one line two.', 'Second para.']);
  });
});
