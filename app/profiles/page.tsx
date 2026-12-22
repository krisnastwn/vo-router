'use client';
import { useEffect, useState } from 'react';
import type { Voice } from '@/lib/connectors/types';
import type { Profile } from '@/lib/profiles';
import type { Candidate } from '@/lib/router';
import { api, platformName } from '../client';
import { Close, Down, Play, Up } from '../icons';

const empty = { id: undefined as string | undefined, name: '', lang: 'id' as 'id' | 'en', voices: [] as Candidate[] };

export default function Profiles() {
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [platforms, setPlatforms] = useState<string[]>([]);
  const [lists, setLists] = useState<Record<string, Voice[]>>({});
  const [form, setForm] = useState(empty);
  const [note, setNote] = useState('');
  const [sample, setSample] = useState('');

  const load = () => api('/api/profiles').then((d) => setProfiles(d.profiles));
  useEffect(() => {
    load().catch(() => {});
    api('/api/platforms')
      .then((d) => setPlatforms(d.platforms.filter((p: { hasKey: boolean }) => p.hasKey).map((p: { platform: string }) => p.platform)))
      .catch(() => {});
  }, []);

  const listKey = (platform: string) => `${platform}:${form.lang}`;
  useEffect(() => {
    for (const { platform } of form.voices) {
      const key = `${platform}:${form.lang}`;
      if (lists[key]) continue;
      api(`/api/voices?platform=${platform}&lang=${form.lang}`)
        .then((d) => setLists((l) => ({ ...l, [key]: d.voices })))
        .catch((e) => setNote(e.message));
    }
  }, [form.voices, form.lang, lists]);

  const setVoices = (voices: Candidate[]) => setForm((f) => ({ ...f, voices }));
  const unused = platforms.filter((p) => !form.voices.some((v) => v.platform === p));

  function move(i: number, step: number) {
    const voices = [...form.voices];
    [voices[i], voices[i + step]] = [voices[i + step], voices[i]];
    setVoices(voices);
  }

  async function listen(candidate: Candidate) {
    setNote('');
    setSample('');
    const preview = lists[listKey(candidate.platform)]?.find((v) => v.id === candidate.voiceId)?.previewUrl;
    if (preview) return setSample(preview);
    const res = await fetch('/api/sample', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...candidate, lang: form.lang }),
    });
    if (!res.ok) return setNote((await res.json().catch(() => ({}))).error ?? 'Could not create a sample');
    setSample(URL.createObjectURL(await res.blob()));
  }

  async function save() {
    setNote('');
    try {
      await api('/api/profiles', { method: 'POST', body: form });
      setForm(empty);
      await load();
    } catch (e) {
      setNote((e as Error).message);
    }
  }

  return (
    <>
      <h1>Voice profiles</h1>
      <p className="muted">Pick similar voices on each platform. The top row is used first; if its quota is too low, the next row takes over.</p>
      <section className="card">
        <div className="row">
          <label>Profile name<input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
          <label>
            Language
            <select value={form.lang} onChange={(e) => setForm({ ...form, lang: e.target.value as 'id' | 'en', voices: [] })}>
              <option value="id">Indonesian</option>
              <option value="en">English</option>
            </select>
          </label>
        </div>
        {form.voices.map((v, i) => (
          <div className="row" key={v.platform}>
            <label>
              Voice {i + 1}
              <select aria-label={`Voice ${i + 1}`} value={v.voiceId} onChange={(e) => setVoices(form.voices.map((x, j) => (j === i ? { ...x, voiceId: e.target.value } : x)))}>
                <option value="">{platformName(v.platform)}: choose a voice…</option>
                {(lists[listKey(v.platform)] ?? []).map((voice) => <option key={voice.id} value={voice.id}>{platformName(v.platform)}: {voice.name}</option>)}
              </select>
            </label>
            <label style={{ flex: 0 }}>
              <span className="row" style={{ flexWrap: 'nowrap' }}>
                <button type="button" className="plain icon" disabled={!v.voiceId} onClick={() => listen(v)} title="Play a sample (uses quota if the platform has no preview)" aria-label="Play a sample"><Play /></button>
                <button type="button" className="plain icon" disabled={i === 0} onClick={() => move(i, -1)} title="Move up" aria-label="Move up"><Up /></button>
                <button type="button" className="plain icon" disabled={i === form.voices.length - 1} onClick={() => move(i, 1)} title="Move down" aria-label="Move down"><Down /></button>
                <button type="button" className="plain icon" onClick={() => setVoices(form.voices.filter((_, j) => j !== i))} title="Remove" aria-label="Remove"><Close /></button>
              </span>
            </label>
          </div>
        ))}
        {sample && <audio controls autoPlay src={sample} />}
        <div className="row">
          <button type="button" className="plain" disabled={!unused.length} onClick={() => setVoices([...form.voices, { platform: unused[0] as Candidate['platform'], voiceId: '' }])}>Add voice</button>
          {unused.length > 1 && form.voices.length > 0 && (
            <label>
              Change the last row's platform
              <select value={form.voices.at(-1)!.platform} onChange={(e) => setVoices([...form.voices.slice(0, -1), { platform: e.target.value as Candidate['platform'], voiceId: '' }])}>
                {[form.voices.at(-1)!.platform, ...unused].map((p) => <option key={p} value={p}>{platformName(p)}</option>)}
              </select>
            </label>
          )}
          <button type="button" onClick={save}>Save profile</button>
        </div>
        {!platforms.length && <p className="muted">Add an API key on the <a href="/platforms">Platforms</a> page first.</p>}
        {note && <p className="error" role="alert">{note}</p>}
      </section>
      <ul>
        {profiles.map((p) => (
          <li className="card row" key={p.id}>
            <span style={{ flex: 1 }}>
              <strong>{p.name}</strong> <span className="muted">{p.lang === 'id' ? 'Indonesian' : 'English'} · {p.voices.map((v) => platformName(v.platform)).join(' → ')}</span>
            </span>
            <button className="plain" onClick={() => setForm({ id: p.id, name: p.name, lang: p.lang, voices: p.voices })}>Edit</button>
            <button className="plain" onClick={() => confirm(`Delete profile ${p.name}?`) && api(`/api/profiles?id=${p.id}`, { method: 'DELETE' }).then(load)}>Delete</button>
          </li>
        ))}
      </ul>
    </>
  );
}
