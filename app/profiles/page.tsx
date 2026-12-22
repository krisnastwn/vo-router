'use client';
import { useEffect, useState } from 'react';
import type { Voice } from '@/lib/connectors/types';
import type { Profile } from '@/lib/profiles';
import type { Candidate } from '@/lib/router';
import { api, NAMES } from '../client';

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
    if (!res.ok) return setNote((await res.json().catch(() => ({}))).error ?? 'Contoh gagal dibuat');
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
      <h1>Profil suara</h1>
      <p className="muted">Pilih suara yang mirip di tiap platform. Urutan teratas dipakai lebih dulu; kalau kuotanya kurang, pindah ke baris berikutnya.</p>
      <section className="card">
        <div className="row">
          <label>Nama profil<input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
          <label>
            Bahasa
            <select value={form.lang} onChange={(e) => setForm({ ...form, lang: e.target.value as 'id' | 'en', voices: [] })}>
              <option value="id">Indonesia</option>
              <option value="en">Inggris</option>
            </select>
          </label>
        </div>
        {form.voices.map((v, i) => (
          <div className="row" key={v.platform}>
            <label>
              Suara {i + 1}
              <select aria-label={`Suara ${i + 1}`} value={v.voiceId} onChange={(e) => setVoices(form.voices.map((x, j) => (j === i ? { ...x, voiceId: e.target.value } : x)))}>
                <option value="">{NAMES[v.platform]}: pilih suara…</option>
                {(lists[listKey(v.platform)] ?? []).map((voice) => <option key={voice.id} value={voice.id}>{NAMES[v.platform]}: {voice.name}</option>)}
              </select>
            </label>
            <label style={{ flex: 0 }}>
              <span className="row" style={{ flexWrap: 'nowrap' }}>
                <button type="button" className="plain" disabled={!v.voiceId} onClick={() => listen(v)} title="Contoh suara (memakai kuota bila platform tidak menyediakan contoh)">▶</button>
                <button type="button" className="plain" disabled={i === 0} onClick={() => move(i, -1)} title="Naikkan">↑</button>
                <button type="button" className="plain" disabled={i === form.voices.length - 1} onClick={() => move(i, 1)} title="Turunkan">↓</button>
                <button type="button" className="plain" onClick={() => setVoices(form.voices.filter((_, j) => j !== i))} title="Hapus">✕</button>
              </span>
            </label>
          </div>
        ))}
        {sample && <audio controls autoPlay src={sample} />}
        <div className="row">
          <button type="button" className="plain" disabled={!unused.length} onClick={() => setVoices([...form.voices, { platform: unused[0] as Candidate['platform'], voiceId: '' }])}>Tambah suara</button>
          {unused.length > 1 && form.voices.length > 0 && (
            <label>
              Ganti platform baris terakhir
              <select value={form.voices.at(-1)!.platform} onChange={(e) => setVoices([...form.voices.slice(0, -1), { platform: e.target.value as Candidate['platform'], voiceId: '' }])}>
                {[form.voices.at(-1)!.platform, ...unused].map((p) => <option key={p} value={p}>{NAMES[p]}</option>)}
              </select>
            </label>
          )}
          <button type="button" onClick={save}>Simpan profil</button>
        </div>
        {!platforms.length && <p className="muted">Isi API key di halaman <a href="/platforms">Platform</a> dulu.</p>}
        {note && <p className="error" role="alert">{note}</p>}
      </section>
      <ul>
        {profiles.map((p) => (
          <li className="card row" key={p.id}>
            <span style={{ flex: 1 }}>
              <strong>{p.name}</strong> <span className="muted">{p.lang === 'id' ? 'Indonesia' : 'Inggris'} · {p.voices.map((v) => NAMES[v.platform]).join(' → ')}</span>
            </span>
            <button className="plain" onClick={() => setForm({ id: p.id, name: p.name, lang: p.lang, voices: p.voices })}>Ubah</button>
            <button className="plain" onClick={() => confirm(`Hapus profil ${p.name}?`) && api(`/api/profiles?id=${p.id}`, { method: 'DELETE' }).then(load)}>Hapus</button>
          </li>
        ))}
      </ul>
    </>
  );
}
