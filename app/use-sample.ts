'use client';
import { useRef, useState } from 'react';

export type SampleRequest = { platform: string; voiceId: string; lang: string; expression?: string };

/** Makes and plays a short sample. One made earlier is played again, so it does not spend quota twice. */
export function useSample(onSpent?: () => void) {
  const [src, setSrc] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const made = useRef<Record<string, string>>({});

  async function play(request: SampleRequest) {
    setError('');
    const id = JSON.stringify(request);
    if (made.current[id]) return setSrc(made.current[id]);
    setBusy(true);
    try {
      const res = await fetch('/api/sample', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: id });
      if (!res.ok) return setError((await res.json().catch(() => ({}))).error ?? 'Could not create a sample');
      made.current[id] = URL.createObjectURL(await res.blob());
      setSrc(made.current[id]);
      onSpent?.();
    } catch {
      setError('Could not create a sample');
    } finally {
      setBusy(false);
    }
  }

  const show = (url: string) => { setSrc(url); setError(''); };
  return { src, error, busy, play, show };
}
