'use client';
import { useEffect, useMemo, useState } from 'react';
import { EXPRESSIONS } from '@/lib/expressions';
import type { Profile } from '@/lib/profiles';
import type { Skip } from '@/lib/router';
import { api, describeSkip, platformName, number } from './client';
import { ProfileSample } from './profile-sample';
import { Summary } from './summary';

type Preview = { chosen: { platform: string } | null; account?: string; units: number; remaining?: number; skips: Skip[] };
type Result = { ok: boolean; id?: string; platform?: string; account?: string; error?: string; units?: number; skips?: Skip[] };

export default function Generate() {
  const [profiles, setProfiles] = useState<Profile[] | null>(null);
  const [profileId, setProfileId] = useState('');
  const [text, setText] = useState('');
  const [commercial, setCommercial] = useState(false);
  const [expression, setExpression] = useState('normal');
  const [picked, setPicked] = useState('');
  const profile = profiles?.find((p) => p.id === profileId);
  const voices = profile?.voices ?? [];
  // Samples spend quota too, so the numbers on the page are read again after one.
  const [spent, setSpent] = useState(0);
  // A choice the current profile has no voice for means Auto.
  const platform = voices.some((v) => v.platform === picked) ? picked : undefined;
  const [plan, setPlan] = useState<Preview | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api('/api/profiles')
      .then((d) => {
        // A script from PULSE Studio arrives here once, with a profile of its language.
        const sent = JSON.parse(sessionStorage.getItem('vo-script') ?? 'null');
        sessionStorage.removeItem('vo-script');
        if (sent) setText(sent.text);
        setProfiles(d.profiles);
        setProfileId((d.profiles.find((p: Profile) => p.lang === sent?.lang) ?? d.profiles[0])?.id ?? '');
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    setPlan(null);
    if (!profileId || !text.trim()) return;
    let stale = false;
    const timer = setTimeout(() => {
      api<Preview>('/api/preview', { method: 'POST', body: { profileId, text, commercial, platform } })
        .then((p) => { if (!stale) { setPlan(p); setError(''); } })
        .catch((e) => { if (!stale) setError(e.message); });
    }, 600);
    return () => { stale = true; clearTimeout(timer); };
  }, [profileId, text, commercial, platform, result, spent]);

  const usage = useMemo(() => ({}), [result, spent]);

  async function generate() {
    setBusy(true);
    setError('');
    setResult(null);
    try {
      setResult(await api<Result>('/api/generate', { method: 'POST', body: { profileId, text, commercial, expression, platform } }));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <h1>Generate a voice-over</h1>
      <Summary refresh={usage} />
      <section className="card">
        <label>
          Profile
          <select value={profileId} onChange={(e) => setProfileId(e.target.value)}>
            {profiles?.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </label>
        {profiles?.length === 0 && <p className="muted">No profiles yet. Add an <a href="/platforms">API key</a>, then create a <a href="/profiles">voice profile</a>.</p>}
        {profile && (
          <ProfileSample
            key={profile.id}
            voices={platform ? voices.filter((v) => v.platform === platform) : voices}
            lang={profile.lang}
            expression={expression}
            onSpent={() => setSpent((n) => n + 1)}
          />
        )}
        <label>
          Platform
          <select value={platform ?? ''} onChange={(e) => setPicked(e.target.value)}>
            <option value="">Auto (switch when quota runs out)</option>
            {voices.map((v) => <option key={v.platform} value={v.platform}>{platformName(v.platform)} only</option>)}
          </select>
        </label>
        <label>
          Expression
          <select value={expression} onChange={(e) => setExpression(e.target.value)}>
            <option value="normal">Normal</option>
            {Object.entries(EXPRESSIONS).map(([value, { label }]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
        {expression !== 'normal' && <p className="muted">The effect differs per platform. In Indonesian, Google and Cartesia mostly change speed and pitch.</p>}
        <label className="inline">
          <input type="checkbox" checked={commercial} onChange={(e) => setCommercial(e.target.checked)} />
          For commercial use
        </label>
        <label>Script<textarea rows={8} value={text} onChange={(e) => setText(e.target.value)} /></label>
        {plan && (
          <p className={plan.chosen ? 'pill ok' : 'pill bad'}>
            {number(plan.units)} characters →{' '}
            {plan.chosen ? `will use ${platformName(plan.chosen.platform)}${plan.account ? ` · ${plan.account}` : ''} (remaining ${number(plan.remaining ?? 0)})` : 'no platform has enough quota'}
          </p>
        )}
        {plan?.skips.map((s, i) => <div key={i} className="muted">{describeSkip(s)}</div>)}
        <div className="actions">
          <button disabled={busy || !profileId || !text.trim()} onClick={generate}>{busy ? 'Processing…' : 'Generate'}</button>
        </div>
        {error && <p className="error" role="alert">{error}</p>}
      </section>
      {result?.ok && (
        <section className="card">
          <h2>Done with {platformName(result.platform!)}{result.account ? ` · ${result.account}` : ''}</h2>
          {result.skips?.map((s, i) => <div key={i} className="muted">Skipped — {describeSkip(s)}</div>)}
          <audio controls src={`/api/audio/${result.id}`} />
          <a href={`/api/audio/${result.id}`} download="vo.mp3">Download MP3</a>
        </section>
      )}
      {result && !result.ok && (
        <section className="card">
          <p className="error">Not generated: no platform can process {number(result.units ?? 0)} characters.</p>
          {result.skips?.map((s, i) => <div key={i}>{describeSkip(s)}</div>)}
        </section>
      )}
    </>
  );
}
