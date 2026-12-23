export function youtubeUrl(text: string): string | null;
export function search(query: string): Promise<{ url: string; title: string; channel: string; length: string }[]>;
export function download(url: string, folder: string): Promise<void>;
