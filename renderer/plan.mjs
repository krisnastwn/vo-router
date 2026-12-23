// Decides when to cut and what to caption. No file or process access.

const SNAP = 0.8; // seconds a cut may move to reach a pause in the voice
const MIN_BEAT = 0.3;

/** One { start, end } per script line: time shared by text length, cuts moved to nearby pauses. */
export function beatTimes(lines, duration, pauses) {
  const total = lines.reduce((sum, l) => sum + l.length, 0);
  const middles = pauses.map((p) => (p.start + p.end) / 2);
  const times = [];
  let start = 0;
  let done = 0;
  for (const [i, line] of lines.entries()) {
    done += line.length;
    let end = duration;
    if (i < lines.length - 1) {
      const guess = (duration * done) / total;
      const usable = middles.filter((m) => Math.abs(m - guess) <= SNAP && m > start + MIN_BEAT && m < duration - MIN_BEAT);
      end = usable.sort((a, b) => Math.abs(a - guess) - Math.abs(b - guess))[0] ?? Math.max(guess, start + Math.min(MIN_BEAT, (duration - start) / 2));
    }
    times.push({ start, end });
    start = end;
  }
  return times;
}

export function shots(times, max = 6) {
  return times.flatMap(({ start, end }) => {
    const n = Math.max(1, Math.ceil((end - start) / max));
    const at = (i) => (i === n ? end : start + ((end - start) * i) / n);
    return Array.from({ length: n }, (_, i) => ({ start: at(i), end: at(i + 1) }));
  });
}

/** One event per spoken word, showing its group of up to 3 words. Word times are estimates. */
export function captions(lines, times) {
  return lines.flatMap((line, i) => {
    const words = line.split(/\s+/).filter(Boolean);
    const total = words.join('').length;
    const { start, end } = times[i];
    let done = 0;
    return words.map((word, n) => {
      const from = start + ((end - start) * done) / total;
      done += word.length;
      const first = n - (n % 3);
      return { start: from, end: start + ((end - start) * done) / total, words: words.slice(first, first + 3), active: n - first };
    });
  });
}

const stamp = (seconds) => {
  const cs = Math.round(seconds * 100);
  const two = (n) => String(n).padStart(2, '0');
  return `${Math.floor(cs / 360000)}:${two(Math.floor(cs / 6000) % 60)}:${two(Math.floor(cs / 100) % 60)}.${two(cs % 100)}`;
};

// Braces and backslashes are commands in a subtitle file.
const clean = (word) => word.replace(/[{}\\]/g, '');

export function toAss(events) {
  const lines = events.map((e) => {
    const text = e.words.map((w, i) => (i === e.active ? `{\\c&H00FFFF&}${clean(w)}{\\r}` : clean(w))).join(' ');
    return `Dialogue: 0,${stamp(e.start)},${stamp(e.end)},Caption,,0,0,0,,${text}`;
  });
  return `[Script Info]
ScriptType: v4.00+
PlayResX: 1080
PlayResY: 1920

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Caption,Arial,76,&H00FFFFFF,&H00FFFFFF,&H00000000,&H00000000,-1,0,0,0,100,100,0,0,1,6,0,2,80,80,400,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
${lines.join('\n')}
`;
}
