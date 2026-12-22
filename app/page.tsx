'use client';
import { useEffect, useState } from 'react';
import type { Profile } from '@/lib/profiles';
import type { Skip } from '@/lib/router';
import { api, describeSkip, NAMES, number } from './client';

type Preview = { chosen: { platform: string } | null; units: number; remaining?: number; skips: Skip[] };
type Result = { ok: boolean; id?: string; platform?: string; error?: string; units?: number; skips?: Skip[] };

export default function Generate() {
  const [profiles, setProfiles] = useState<Profile[] | null>(null);
  const [profileId, setProfileId] = useState('');
  const [text, setText] = useState('');
  const [commercial, setCommercial] = useState(false);
  const [plan, setPlan] = useState<Preview | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api('/api/profiles')
      .then((d) => {
        setProfiles(d.profiles);
        setProfileId(d.profiles[0]?.id ?? '');
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    setPlan(null);
    if (!profileId || !text.trim()) return;
    let stale = false;
    const timer = setTimeout(() => {
      api<Preview>('/api/preview', { method: 'POST', body: { profileId, text, commercial } })
        .then((p) => { if (!stale) { setPlan(p); setError(''); } })
        .catch((e) => { if (!stale) setError(e.message); });
    }, 600);
    return () => { stale = true; clearTimeout(timer); };
  }, [profileId, text, commercial, result]);

  async function generate() {
    setBusy(true);
    setError('');
    setResult(null);
    try {
      setResult(await api<Result>('/api/generate', { method: 'POST', body: { profileId, text, commercial } }));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <h1>Generate VO</h1>
      <section className="card">
        <label>
          Profil
          <select value={profileId} onChange={(e) => setProfileId(e.target.value)}>
            {profiles?.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </label>
        {profiles?.length === 0 && <p className="muted">Belum ada profil. Isi <a href="/platforms">API key</a>, lalu buat <a href="/profiles">profil suara</a>.</p>}
        <label className="inline">
          <input type="checkbox" checked={commercial} onChange={(e) => setCommercial(e.target.checked)} />
          Untuk komersial
        </label>
        <label>Naskah<textarea rows={8} value={text} onChange={(e) => setText(e.target.value)} /></label>
        {plan && (
          <p className={plan.chosen ? '' : 'error'}>
            {number(plan.units)} karakter →{' '}
            {plan.chosen ? `akan pakai: ${NAMES[plan.chosen.platform]} (sisa ${number(plan.remaining ?? 0)})` : 'tidak ada platform yang cukup'}
          </p>
        )}
        {plan?.skips.map((s) => <div key={s.platform} className="muted">{describeSkip(s)}</div>)}
        <button disabled={busy || !profileId || !text.trim()} onClick={generate}>{busy ? 'Memproses…' : 'Generate'}</button>
        {error && <p className="error" role="alert">{error}</p>}
      </section>
      {result?.ok && (
        <section className="card">
          <h2>Selesai dengan {NAMES[result.platform!]}</h2>
          {result.skips?.map((s) => <div key={s.platform} className="muted">Dilewati — {describeSkip(s)}</div>)}
          <audio controls src={`/api/audio/${result.id}`} />
          <a href={`/api/audio/${result.id}`} download="vo.mp3">Unduh MP3</a>
        </section>
      )}
      {result && !result.ok && (
        <section className="card">
          <p className="error">Tidak digenerate: tidak ada platform yang bisa memproses {number(result.units ?? 0)} karakter.</p>
          {result.skips?.map((s) => <div key={s.platform}>{describeSkip(s)}</div>)}
        </section>
      )}
    </>
  );
}
