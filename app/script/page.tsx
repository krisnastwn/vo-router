'use client';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { checkScript, fullText, seconds, SEGMENTS, type Script } from '@/lib/pulse';
import { LENGTHS, TONES, type Brief } from '@/lib/writer-options';
import { api } from '../client';

const DRAFT = 'vo-pulse-draft';
const EMPTY: Brief = { topic: '', niche: '', audience: '', lang: 'id', tone: 'santai', length: 45 };

export default function Studio() {
  const router = useRouter();
  const [saved, setSaved] = useState<boolean | null>(null);
  const [key, setKey] = useState('');
  const [brief, setBrief] = useState<Brief>(EMPTY);
  const [hooks, setHooks] = useState<string[]>([]);
  const [hook, setHook] = useState('');
  const [script, setScript] = useState<Script | null>(null);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [loaded, setLoaded] = useState(false);

  // The draft survives a visit to another page.
  useEffect(() => {
    const draft = JSON.parse(sessionStorage.getItem(DRAFT) ?? 'null');
    if (draft) { setBrief(draft.brief); setHooks(draft.hooks); setHook(draft.hook); setScript(draft.script); }
    setLoaded(true);
    api<{ saved: boolean }>('/api/writer-key').then((d) => setSaved(d.saved)).catch((e) => setError(e.message));
  }, []);
  useEffect(() => {
    if (loaded) sessionStorage.setItem(DRAFT, JSON.stringify({ brief, hooks, hook, script }));
  }, [loaded, brief, hooks, hook, script]);

  const set = (patch: Partial<Brief>) => setBrief((b) => ({ ...b, ...patch }));

  async function run(name: string, task: () => Promise<void>) {
    setBusy(name);
    setError('');
    try {
      await task();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy('');
    }
  }

  const saveKey = () => run('key', async () => {
    await api('/api/writer-key', { method: 'PUT', body: { key } });
    setKey('');
    setSaved(true);
  });
  const removeKey = () => run('key', async () => {
    await api('/api/writer-key', { method: 'DELETE' });
    setSaved(false);
  });
  const suggest = () => run('hooks', async () => {
    setHooks((await api<{ hooks: string[] }>('/api/script', { method: 'POST', body: { ...brief, action: 'hooks' } })).hooks);
    setHook('');
  });
  const write = () => run('write', async () => {
    setScript((await api<{ script: Script }>('/api/script', { method: 'POST', body: { ...brief, action: 'write', hook } })).script);
  });

  function send() {
    sessionStorage.setItem('vo-script', JSON.stringify({ text: fullText(script!), lang: brief.lang }));
    router.push('/');
  }

  // One beat per line, which is what the renderer cuts on.
  function download() {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([fullText(script!) + '\n'], { type: 'text/plain' }));
    link.download = 'script.txt';
    link.click();
    URL.revokeObjectURL(link.href);
  }

  const ready = saved && brief.topic.trim() && !busy;

  return (
    <>
      <h1>PULSE Studio</h1>
      <section className="card">
        {saved ? (
          <div className="head">
            <p className="muted">Gemini key saved.</p>
            <button className="plain danger" disabled={!!busy} onClick={removeKey}>Remove key</button>
          </div>
        ) : (
          <>
            <label>Gemini API key<input type="password" autoComplete="off" value={key} onChange={(e) => setKey(e.target.value)} /></label>
            <p className="muted">Get one at <a href="https://aistudio.google.com/apikey" target="_blank" rel="noreferrer">Google AI Studio</a>. It writes the scripts.</p>
            <div className="actions"><button disabled={!key.trim() || !!busy} onClick={saveKey}>Save key</button></div>
          </>
        )}
      </section>

      <section className="card">
        <label>Topic<input value={brief.topic} maxLength={300} onChange={(e) => set({ topic: e.target.value })} /></label>
        <div className="row">
          <label>Niche<input value={brief.niche} maxLength={300} onChange={(e) => set({ niche: e.target.value })} /></label>
          <label>Audience<input value={brief.audience} maxLength={300} onChange={(e) => set({ audience: e.target.value })} /></label>
        </div>
        <div className="row">
          <label>Language
            <select value={brief.lang} onChange={(e) => set({ lang: e.target.value as Brief['lang'] })}>
              <option value="id">Indonesian</option>
              <option value="en">English</option>
            </select>
          </label>
          <label>Tone
            <select value={brief.tone} onChange={(e) => set({ tone: e.target.value as Brief['tone'] })}>
              {TONES.map((t) => <option key={t}>{t}</option>)}
            </select>
          </label>
          <label>Length
            <select value={brief.length} onChange={(e) => set({ length: Number(e.target.value) as Brief['length'] })}>
              {LENGTHS.map((l) => <option key={l} value={l}>{l} seconds</option>)}
            </select>
          </label>
        </div>
        {hooks.length > 0 && (
          <div className="hooks">
            <p className="muted">Pick a hook, or write the script without picking one.</p>
            {hooks.map((h) => <button key={h} className="plain" aria-pressed={h === hook} onClick={() => setHook(h === hook ? '' : h)}>{h}</button>)}
          </div>
        )}
        <div className="actions head">
          <button className="plain" disabled={!ready} onClick={suggest}>{busy === 'hooks' ? 'Thinking…' : 'Suggest 10 hooks'}</button>
          <button disabled={!ready} onClick={write}>{busy === 'write' ? 'Writing…' : 'Write script'}</button>
        </div>
        {error && <p className="error" role="alert">{error}</p>}
      </section>

      {script && (
        <section className="card">
          {SEGMENTS.map((s) => {
            const value = s.key === 'lock' ? script.lock.join('\n') : script[s.key];
            return (
              <label key={s.key}>
                <strong>{s.label}</strong> · {s.time} · about {Math.round(seconds(value))}s written
                <textarea
                  rows={s.key === 'lock' ? 7 : 2}
                  value={value}
                  onChange={(e) => setScript({ ...script, [s.key]: s.key === 'lock' ? e.target.value.split('\n') : e.target.value })}
                />
                <span>{s.hint}</span>
              </label>
            );
          })}
          <ul className="checks">
            {checkScript(script).map((c) => <li key={c.id} className={c.ok ? 'good' : 'todo'}>{c.ok ? 'OK' : 'Fix'} · {c.label}</li>)}
          </ul>
          <p className="muted">Timings are estimates. Check the facts before you publish.</p>
          <div className="actions head">
            <button className="plain" disabled={!fullText(script)} onClick={download}>Download script.txt</button>
            <button disabled={!fullText(script)} onClick={send}>Use for voice-over</button>
          </div>
        </section>
      )}
    </>
  );
}
