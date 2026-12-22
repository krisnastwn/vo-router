export type Measure = 'bytes' | 'chars';

export function chunkText(text: string, size: number, measure: Measure): string[] {
  const length = (s: string) => (measure === 'bytes' ? Buffer.byteLength(s) : [...s].length);
  const chunks: string[] = [];
  let current = '';
  const flush = () => {
    if (current.trim()) chunks.push(current.trim());
    current = '';
  };
  // Potong di akhir kalimat; bila masih terlalu panjang, di spasi, lalu per code point.
  const splitters = [/[^.!?…\n]*[.!?…\n]+\s*|[^.!?…\n]+/g, /\S+\s*/g];
  const add = (piece: string, level: number) => {
    if (length((current + piece).trim()) <= size) {
      current += piece;
      return;
    }
    if (length(piece.trim()) <= size) {
      flush();
      current = piece;
      return;
    }
    const parts = level < splitters.length ? (piece.match(splitters[level]) ?? []) : [...piece];
    for (const part of parts) add(part, level + 1);
  };
  for (const sentence of text.trim().match(splitters[0]) ?? []) add(sentence, 1);
  flush();
  return chunks;
}
