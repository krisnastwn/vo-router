'use client';
import { useEffect, useState } from 'react';
import { api, bucketName, NAMES } from '../client';
import { Down, Up } from '../icons';
import { Meter, ModelDetails, type Usage } from '../meter';

type Settings = { limits: Record<string, number>; safety: number; resetDay: number; commercial: boolean };
type Account = Settings & { slot: number; label: string; keyStatus: string; usage: Usage[] };
type Item = { platform: string; multi: boolean; defaults: Settings; accounts: Account[] };
type Done = (note: string) => void;

const GUIDES: Record<string, string> = {
  google: 'Google Cloud Console: create a project, enable billing and the "Cloud Text-to-Speech API", then create an API key restricted to that API. Set a budget alert too, because usage above the free quota is billed.',
  cartesia: 'play.cartesia.ai: sign up, then create a key under API Keys. The free plan is not for commercial use.',
  elevenlabs: 'elevenlabs.io: sign up, then create an API key with Text to Speech, Voices and User (read) permissions. The free plan is not for commercial use.',
};

function AccountForm({ item, account, done }: { item: Item; account?: Account; done: Done }) {
  const start = account ?? item.defaults;
  const [form, setForm] = useState({
    key: '', label: account?.label ?? '', limits: start.limits, safety: start.safety, resetDay: start.resetDay, commercial: start.commercial,
  });
  const [error, setError] = useState('');

  async function save() {
    setError('');
    try {
      await api('/api/platforms', { method: 'PUT', body: { platform: item.platform, slot: account?.slot ?? (item.accounts.length ? 'new' : 1), ...form } });
      setForm((f) => ({ ...f, key: '' }));
      done('Saved.');
    } catch (e) {
      setError((e as Error).message);
    }
  }

  return (
    <div className="stack" data-testid={account ? undefined : 'new-account'}>
      <div className="row">
        {item.multi && <label>Account name<input value={form.label} placeholder="e.g. Work" onChange={(e) => setForm({ ...form, label: e.target.value })} /></label>}
        <label>
          API key
          <input type="password" autoComplete="off" value={form.key} placeholder={account ? 'Saved — type to replace' : ''} onChange={(e) => setForm({ ...form, key: e.target.value })} />
        </label>
      </div>
      <details>
        <summary>Quota settings</summary>
        <div className="row">
          {Object.entries(form.limits).map(([bucket, limit]) => (
            <label key={bucket}>
              Quota {bucket === 'default' ? 'per month' : bucketName(bucket)}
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
      </details>
      <div><button onClick={save}>Save</button></div>
      {error && <p className="error" role="alert">{error}</p>}
    </div>
  );
}

function Platform({ item, reload }: { item: Item; reload: () => Promise<void> }) {
  const [adding, setAdding] = useState(false);
  const [note, setNote] = useState('');
  const done: Done = (text) => { reload().then(() => { setAdding(false); setNote(text); }); };
  const fail = (e: Error) => setNote(e.message);

  const move = (slot: number, step: -1 | 1) =>
    api('/api/platforms', { method: 'PATCH', body: { platform: item.platform, slot, move: step } }).then(() => done('Order saved.')).catch(fail);
  const remove = (account: Account) =>
    confirm(`Delete the ${NAMES[item.platform]} API key "${account.label}"?`) &&
    api(`/api/platforms?platform=${item.platform}&slot=${account.slot}`, { method: 'DELETE' }).then(() => done('Key deleted.')).catch(fail);

  return (
    <section className="card stack" data-testid={`platform-${item.platform}`}>
      <div className="head">
        <h2>{NAMES[item.platform]}</h2>
        {item.multi && item.accounts.length > 0 && (
          <button className="plain" onClick={() => setAdding(!adding)}>{adding ? 'Cancel' : 'Add account'}</button>
        )}
      </div>
      <details><summary>How to get a key</summary><p className="muted">{GUIDES[item.platform]}</p></details>

      {item.accounts.map((account, i) => (
        <div className="account stack" key={account.slot}>
          <div className="head">
            <strong>{item.multi ? `${i + 1}. ${account.label}` : 'Your account'}</strong>
            {account.keyStatus === 'rejected' && <span className="pill bad">Key rejected — save a new one</span>}
            {item.accounts.length > 1 && (
              <>
                <button className="plain icon" title="Move up" aria-label="Move up" disabled={i === 0} onClick={() => move(account.slot, -1)}><Up /></button>
                <button className="plain icon" title="Move down" aria-label="Move down" disabled={i === item.accounts.length - 1} onClick={() => move(account.slot, 1)}><Down /></button>
              </>
            )}
            <button className="plain danger" onClick={() => remove(account)}>Delete key</button>
          </div>
          {account.usage.map((u) => <Meter key={u.bucket} label={bucketName(u.bucket)} used={u.used} cap={u.cap} />)}
          <ModelDetails usage={account.usage} />
          <details open={account.keyStatus === 'rejected'}>
            <summary>Edit</summary>
            <AccountForm item={item} account={account} done={done} />
          </details>
        </div>
      ))}

      {(!item.accounts.length || adding) && <AccountForm item={item} done={done} />}
      {note && <p role="status">{note}</p>}
    </section>
  );
}

function ApiToken() {
  const [token, setToken] = useState('');
  const [note, setNote] = useState('');
  return (
    <section className="card stack">
      <h2>API token</h2>
      <p className="muted">For other apps: POST /v1/audio/speech with the header Authorization: Bearer (token) and the body {'{"voice": "profile name", "input": "script"}'}.</p>
      <div className="row">
        <button onClick={() => api('/api/tokens', { method: 'POST' }).then((d) => { setToken(d.token); setNote('Copy it now; the token will not be shown again.'); })}>Create token</button>
        <button className="plain danger" onClick={() => confirm('Revoke all tokens?') && api('/api/tokens', { method: 'DELETE' }).then(() => { setToken(''); setNote('All tokens revoked.'); })}>Revoke all</button>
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
      {items.map((item) => <Platform key={item.platform} item={item} reload={load} />)}
      <ApiToken />
    </>
  );
}
