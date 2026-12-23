export const TONES = ['santai', 'serius', 'dramatis', 'edukatif', 'mengejutkan'] as const;
export const LENGTHS = [30, 45, 60] as const;

export type Brief = { topic: string; niche: string; audience: string; lang: 'id' | 'en'; tone: (typeof TONES)[number]; length: (typeof LENGTHS)[number] };
