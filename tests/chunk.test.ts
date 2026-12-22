import { expect, it } from 'vitest';
import { chunkText } from '../lib/chunk';

it('naskah pendek tidak dipotong', () => {
  expect(chunkText('Halo dunia. Apa kabar?', 100, 'chars')).toEqual(['Halo dunia. Apa kabar?']);
});

it('memotong di akhir kalimat, lalu di spasi', () => {
  expect(chunkText('Satu. Dua. Tiga.', 10, 'chars')).toEqual(['Satu. Dua.', 'Tiga.']);
  expect(chunkText('satu dua tiga empat', 9, 'chars')).toEqual(['satu dua', 'tiga', 'empat']);
});

it('emoji tanpa spasi tidak rusak dan tiap potongan di bawah batas byte', () => {
  const long = '😀'.repeat(3000);
  const parts = chunkText(long, 4500, 'bytes');
  expect(parts.join('')).toBe(long);
  expect(parts.every((p) => Buffer.byteLength(p) <= 4500)).toBe(true);
});

it('hanya spasi menghasilkan daftar kosong', () => {
  expect(chunkText('   \n ', 10, 'chars')).toEqual([]);
});
