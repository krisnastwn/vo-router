export type Span = { start: number; end: number };
export type Caption = Span & { words: string[]; active: number };
export function beatTimes(lines: string[], duration: number, pauses: Span[]): Span[];
export function shots(times: Span[], max?: number): Span[];
export function captions(lines: string[], times: Span[]): Caption[];
export function toAss(events: Caption[]): string;
