import { expect, it } from 'vitest';
import { chunkText } from '../lib/chunk';

it('does not split a short script', () => {
  expect(chunkText('Hello world. How are you?', 100, 'chars')).toEqual(['Hello world. How are you?']);
});

it('splits at sentence ends, then at spaces', () => {
  expect(chunkText('One. Two. Six.', 10, 'chars')).toEqual(['One. Two.', 'Six.']);
  expect(chunkText('abcd efg hijk lmnop', 9, 'chars')).toEqual(['abcd efg', 'hijk', 'lmnop']);
});

it('keeps emoji without spaces intact and every chunk under the byte limit', () => {
  const long = '😀'.repeat(3000);
  const parts = chunkText(long, 4500, 'bytes');
  expect(parts.join('')).toBe(long);
  expect(parts.every((p) => Buffer.byteLength(p) <= 4500)).toBe(true);
});

it('returns nothing for whitespace only', () => {
  expect(chunkText('   \n ', 10, 'chars')).toEqual([]);
});
