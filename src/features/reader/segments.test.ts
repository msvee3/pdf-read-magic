import { describe, expect, it } from 'vitest';
import { findMatches, searchBlocks, segmentize } from './segments';

describe('segmentize', () => {
  it('returns one plain segment without ranges', () => {
    expect(segmentize('hello', [])).toEqual([{ text: 'hello', ranges: [] }]);
  });
  it('splits around a highlight and handles overlaps', () => {
    const segs = segmentize('abcdefghij', [
      { id: 'a', start: 2, end: 6, kind: 'yellow' },
      { id: 'b', start: 4, end: 8, kind: 'search' },
    ]);
    expect(segs.map((s) => [s.text, s.ranges.map((r) => r.id)])).toEqual([
      ['ab', []],
      ['cd', ['a']],
      ['ef', ['a', 'b']],
      ['gh', ['b']],
      ['ij', []],
    ]);
  });
  it('clamps out of range offsets', () => {
    const segs = segmentize('abc', [{ id: 'x', start: -5, end: 99, kind: 'green' }]);
    expect(segs).toHaveLength(1);
    expect(segs[0].ranges).toHaveLength(1);
  });
});

describe('search', () => {
  it('finds case-insensitive matches and ignores very short queries', () => {
    expect(findMatches('The cat and the Cat', 'cat')).toHaveLength(2);
    expect(findMatches('abc', 'a')).toHaveLength(0);
  });
  it('builds snippets per block', () => {
    const hits = searchBlocks(
      [
        { idx: 0, page: 1, text: 'nothing here' },
        { idx: 1, page: 2, text: 'the quick brown fox jumps' },
      ],
      'brown',
    );
    expect(hits).toHaveLength(1);
    expect(hits[0]).toMatchObject({ blockIdx: 1, page: 2, count: 1 });
    expect(hits[0].snippet).toContain('brown');
  });
});
