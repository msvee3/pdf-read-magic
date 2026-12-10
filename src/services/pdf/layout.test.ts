import { describe, expect, it } from 'vitest';
import { itemsToLines, type Item } from './layout';

const item = (str: string, x: number, y: number, w = str.length * 5, s = 10): Item => ({ str, x, y, w, s });

describe('itemsToLines', () => {
  it('merges words on a row and orders rows top-down', () => {
    const lines = itemsToLines([item('world', 40, 100), item('Hello', 10, 100), item('Second', 10, 120)], 600);
    expect(lines.map((l) => l.t)).toEqual(['Hello world', 'Second']);
  });

  it('reads two columns left-then-right', () => {
    const items: Item[] = [];
    for (let r = 0; r < 8; r++) {
      items.push(item(`L${r} left text here`, 50, 100 + r * 14, 150));
      items.push(item(`R${r} right text here`, 340, 100 + r * 14, 150));
    }
    const lines = itemsToLines(items, 600);
    const texts = lines.map((l) => l.t[0] + l.t[1]);
    expect(texts).toEqual(['L0', 'L1', 'L2', 'L3', 'L4', 'L5', 'L6', 'L7', 'R0', 'R1', 'R2', 'R3', 'R4', 'R5', 'R6', 'R7']);
  });
});

