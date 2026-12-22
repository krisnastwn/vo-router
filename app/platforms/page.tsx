'use client';
import { useEffect, useState } from 'react';
import { api, NAMES, number } from '../client';

type Item = {
  platform: string; hasKey: boolean; keyStatus: string; limits: Record<string, number>;
  safety: number; resetDay: number; commercial: boolean; usage: { bucket: string; used: number; cap: number }[];
};

const GUIDES: Record<string, string> = {
  google: 'Google Cloud Console: create a project, enable billing and the "Cloud Text-to-Speech API", then create an API key restricted to that API. Set a budget alert too, because usage above the free quota is billed.',
  cartesia: 'play.cartesia.ai: sign up, then create a key under API Keys. The free plan is not for commercial use.',
  elevenlabs: 'elevenlabs.io: sign up, then create an API key with Text to Speech, Voices and User (read) permissions. The free plan is not for commercial use.',
};

function Card({ item, reload }: { item: Item; reload: () => void }) {
  const [form, setForm] = useState({ key: '', limits: item.limits, safety: item.safety, resetDay: item.resetDay, commercial: item.commercial });
  const [note, setNote] = useState('');

  async function save() {
    setNote('');
    try {
      await api('/api/platforms', { method: 'PUT', body: { platform: item.platform, ...form } });
      setForm((f) => ({ ...f, key: '' }));
      setNote('Saved.');
      reload();
    } catch (e) {
      setNote((e as Error).message);
    }
  }

  return (
    <section className="card" data-testid={`platform-${item.platform}`}>
      <h2>{NAMES[item.platform]}</h2>
      <p className="muted">{GUIDES[item.platform]}</p>
      {item.keyStatus === 'rejected' && <p className="error">The platform rejected this API key. Save a new one.</p>}
      <label>
        API key
        <input type="password" autoComplete="off" value={form.key} placeholder={item.hasKey ? 'Saved — type to replace' : ''} onChange={(e) => setForm({ ...form, key: e.target.value })} />
      </label>
      <div className="row">
        {Object.entries(form.limits).map(([bucket, limit]) => (
          <label key={bucket}>
            Quota {bucket === 'default' ? 'per month' : bucket}
            <input type="number" min={0} value={limit} onChange={(e) => setForm({ ...form, limits: { ...form.limits, [bucket]: Number(e.target.value) } })} />
          </label>
        ))}
      </div>
      <div className="row">
        {item.platform !== 'google' && (
          <label>Reset day (1–28)<input type="number" min={1} max={28} value={form.resetDay} onChange={(e) => setForm({ ...form, resetDay: Number(e.target.value) })} /></label>
        )}
        <label>Safety limit (%)<input type="number" min={1} max={100} value={Math.round(form.safety * 100)} onChange={(e) => setForm({ ...form, safety: Number(e.target.value) / 100 })} /></label>
      </div>
      <label className="inline">
        <input type="checkbox" checked={form.commercial} onChange={(e) => setForm({ ...form, commercial: e.target.checked })} />
        This plan allows commercial use
      </label>
      <div className="row">
        <button onClick={save}>Save</button>
        {item.hasKey && (
          <button
            className="plain"
            onClick={() => confirm(`Delete the ${NAMES[item.platform]} API key?`) && api(`/api/platforms?platform=${item.platform}`, { method: 'DELETE' }).then(() => { setNote('Key deleted.'); reload(); })}
          >
            Delete key
          </button>
        )}
      </div>
      {note && <p role="status">{note}</p>}
      {item.hasKey && item.usage.map((u) => (
        <div key={u.bucket} className="muted">
          {u.bucket === 'default' ? 'Remaining' : `Remaining ${u.bucket}`}: {number(Math.max(u.cap - u.used, 0))} of {number(u.cap)}
          <progress max={u.cap || 1} value={Math.min(u.used, u.cap)} />
        </div>
      ))}
    </section>
  );
}

function ApiToken() {
  const [token, setToken] = useState('');
  const [note, setNote] = useState('');
  return (
    <section className="card">
      <h2>API token</h2>
      <p className="muted">For other apps: POST /v1/audio/speech with the header Authorization: Bearer (token) and the body {'{"voice": "profile name", "input": "script"}'}.</p>
      <div className="row">
        <button onClick={() => api('/api/tokens', { method: 'POST' }).then((d) => { setToken(d.token); setNote('Copy it now; the token will not be shown again.'); })}>Create token</button>
        <button className="plain" onClick={() => confirm('Revoke all tokens?') && api('/api/tokens', { method: 'DELETE' }).then(() => { setToken(''); setNote('All tokens revoked.'); })}>Revoke all</button>
      </div>
      {token && <input readOnly aria-label="API token" value={token} onFocus={(e) => e.target.select()} />}
      {note && <p role="status">{note}</p>}
    </section>
  );
}

export default function Platforms() {
  const [items, setItems] = useState<Item[]>([]);
  const load = () => api('/api/platforms').then((d) => setItems(d.platforms)).catch(() => {});
  useEffect(() => { load(); }, []);

  return (
    <>
      <h1>Platforms</h1>
      <p className="muted">This app tracks your remaining quota itself. Usage outside this app is not counted unless the platform reports it. Check the default quota numbers against each platform's official page.</p>
      {items.map((item) => <Card key={item.platform} item={item} reload={load} />)}
      <ApiToken />
    </>
  );
}
