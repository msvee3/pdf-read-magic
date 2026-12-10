import { describe, expect, it } from 'vitest';
import type { DocRecord, Highlight, Note } from '@/types';
import { buildMarkdown } from './exporter';

const doc = { id: 'd', title: 'My Book' } as DocRecord;
const h: Highlight = { id: 'h1', docId: 'd', blockIdx: 1, start: 0, end: 5, quote: 'Hello\nworld', page: 3, color: 'yellow', createdAt: 0 };
const n: Note = { id: 'n1', docId: 'd', page: 3, highlightId: 'h1', text: 'Great line', createdAt: 0, updatedAt: 0 };

describe('buildMarkdown', () => {
  it('exports highlights with their notes', () => {
    const md = buildMarkdown([{ doc, highlights: [h], notes: [n], bookmarks: [] }], { highlights: true, notes: true });
    expect(md).toContain('## My Book');
    expect(md).toContain('> Hello world');
    expect(md).toContain('page 3');
    expect(md).toContain('**Note:** Great line');
  });
  it('can export highlights only, and says so when empty', () => {
    const md = buildMarkdown([{ doc, highlights: [h], notes: [n], bookmarks: [] }], { highlights: true, notes: false });
    expect(md).not.toContain('Great line');
    expect(buildMarkdown([], { highlights: true, notes: true })).toContain('Nothing to export');
  });
});
