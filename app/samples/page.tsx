'use client';
import { useEffect, useRef, useState } from 'react';
import type { Lang, Platform, Voice } from '@/lib/connectors/types';
import { voicesByModel } from '@/lib/models';
import { api, NAMES } from '../client';
import { Play } from '../icons';

type Item = { platform: Platform; hasKey: boolean };

function Model({ platform, lang, label, voices }: { platform: Platform; lang: Lang; label: string; voices: Voice[] }) {
  const [voiceId, setVoiceId] = useState(voices[0]?.id ?? '');
  const [src, setSrc] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const made = useRef<Record<string, string>>({});
  const voice = voices.find((v) => v.id === voiceId);

  if (!voice) return <div className="sample"><h3>{label}</h3><p className="muted">No voices for this language.</p></div>;

  async function generate() {
    setError('');
    // A sample made earlier is played again, so it does not spend quota twice.
    if (made.current[voiceId]) return setSrc(made.current[voiceId]);
    setBusy(true);
    try {
      const res = await fetch('/api/sample', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ platform, voiceId, lang }),
      });
      if (!res.ok) return setError((await res.json().catch(() => ({}))).error ?? 'Could not create a sample');
      made.current[voiceId] = URL.createObjectURL(await res.blob());
      setSrc(made.current[voiceId]);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="sample">
      <h3>{label}</h3>
      <div className="row">
        <label>
          Voice
          <select aria-label={`${NAMES[platform]} ${label} voice`} value={voiceId} onChange={(e) => { setVoiceId(e.target.value); setSrc(''); setError(''); }}>
            {voices.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
          </select>
        </label>
        {voice.previewUrl && <button type="button" className="plain with-icon" onClick={() => setSrc(voice.previewUrl!)}><Play /> Free preview</button>}
        <button type="button" className="with-icon" disabled={busy} onClick={generate} aria-label={`Play ${NAMES[platform]} ${label} sample`}>
          <Play /> {busy ? 'Creating…' : 'Play sample'}
        </button>
      </div>
      {src && <audio controls autoPlay src={src} />}
      {error && <p className="error" role="alert">{error}</p>}
    </div>
  );
}

function PlatformSamples({ item, lang }: { item: Item; lang: Lang }) {
  const [voices, setVoices] = useState<Voice[] | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!item.hasKey) return;
    let stale = false;
    api(`/api/voices?platform=${item.platform}&lang=${lang}`)
      .then((d) => { if (!stale) setVoices(d.voices); })
      .catch((e) => { if (!stale) setError(e.message); });
    return () => { stale = true; };
  }, [item.platform, item.hasKey, lang]);

  return (
    <section className="card stack" data-testid={`samples-${item.platform}`}>
      <h2>{NAMES[item.platform]}</h2>
      {item.platform === 'elevenlabs' && <p className="muted">A free preview comes from ElevenLabs and may be in another language.</p>}
      {!item.hasKey && <p className="muted">Not set up. <a href="/platforms">Add an API key</a></p>}
      {error && <p className="error" role="alert">{error}</p>}
      {item.hasKey && !voices && !error && <p className="muted">Loading voices…</p>}
      {voices && voicesByModel(item.platform, voices).map((m) => <Model key={m.label} platform={item.platform} lang={lang} label={m.label} voices={m.voices} />)}
    </section>
  );
}

export default function Samples() {
  const [items, setItems] = useState<Item[]>([]);
  const [lang, setLang] = useState<Lang>('id');
  useEffect(() => { api('/api/platforms').then((d) => setItems(d.platforms)).catch(() => {}); }, []);

  return (
    <>
      <h1>Voice samples</h1>
      <p className="muted">Play sample reads one short sentence (about 30 characters) and counts against that platform's quota. Playing the same voice again on this page is free.</p>
      <div className="row">
        <label className="narrow">
          Language
          <select value={lang} onChange={(e) => setLang(e.target.value as Lang)}>
            <option value="id">Indonesian</option>
            <option value="en">English</option>
          </select>
        </label>
      </div>
      {items.map((item) => <PlatformSamples key={`${item.platform}:${lang}`} item={item} lang={lang} />)}
    </>
  );
}
