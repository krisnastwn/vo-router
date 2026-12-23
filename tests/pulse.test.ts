import { describe, expect, it } from 'vitest';
import { checkScript, fullText, parseScript, seconds, type Script } from '../lib/pulse';

const words = (n: number) => Array(n).fill('kata').join(' ');
const good: Script = {
  provoke: words(5),
  uncertainty: words(12),
  lock: [words(15), words(15), words(15), words(15)],
  satisfy: words(30),
  echo: words(8),
};
const failed = (script: Script) => checkScript(script).filter((c) => !c.ok).map((c) => c.id);

describe('PULSE rules', () => {
  it('estimates 2.5 words per second', () => {
    expect(seconds(words(10))).toBe(4);
    expect(seconds('  ')).toBe(0);
  });
  it('passes a script that follows the framework', () => {
    expect(failed(good)).toEqual([]);
  });
  it('flags a long or greeting hook', () => {
    expect(failed({ ...good, provoke: words(12) })).toEqual(['hook-length']);
    expect(failed({ ...good, provoke: 'Halo guys apa kabar' })).toEqual(['no-greeting']);
    expect(failed({ ...good, provoke: 'Halo' + ', teman' })).toEqual(['no-greeting']);
    expect(failed({ ...good, provoke: 'Haiti punya rahasia' })).toEqual([]);
  });
  it('flags a lock beat longer than 7 seconds', () => {
    expect(failed({ ...good, lock: [words(20), words(15), words(15)] })).toEqual(['beats']);
  });
  it('flags asking to like or subscribe, anywhere', () => {
    expect(failed({ ...good, echo: 'Jangan lupa subscribe ya' })).toEqual(['no-cta']);
  });
  it('flags a total outside 30-60 seconds and empty segments', () => {
    expect(failed({ ...good, satisfy: words(120) })).toContain('total');
    expect(failed({ ...good, echo: '' })).toContain('complete');
    expect(failed({ ...good, lock: [] })).toContain('complete');
  });
  it('joins the text without gaps left by empty parts', () => {
    expect(fullText({ ...good, provoke: ' a ', uncertainty: '', lock: ['b', ' '], satisfy: 'c', echo: 'd' })).toBe('a\nb\nc\nd');
  });
  it('rejects a reply that is not a script', () => {
    for (const bad of [null, 'x', {}, { ...good, lock: 'x' }, { ...good, echo: 3 }, { ...good, lock: [1] }]) {
      expect(() => parseScript(bad)).toThrow('did not return a usable script');
    }
    expect(parseScript({ ...good, extra: 1 })).toEqual(good);
  });
});
