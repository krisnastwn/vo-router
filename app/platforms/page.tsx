'use client';
import { useEffect, useState } from 'react';
import { api, NAMES, number } from '../client';

type Item = {
  platform: string; hasKey: boolean; keyStatus: string; limits: Record<string, number>;
  safety: number; resetDay: number; commercial: boolean; usage: { bucket: string; used: number; cap: number }[];
};

const GUIDES: Record<string, string> = {
  google: 'Google Cloud Console: buat project, aktifkan billing dan "Cloud Text-to-Speech API", lalu buat API key yang dibatasi ke API itu. Pasang juga peringatan anggaran (budget alert), karena pemakaian di atas jatah gratis ditagih.',
  cartesia: 'play.cartesia.ai: daftar, lalu buat key di menu API Keys. Paket gratis tidak untuk komersial.',
  elevenlabs: 'elevenlabs.io: daftar, lalu buat API key dengan izin Text to Speech, Voices, dan User (baca). Paket gratis tidak untuk komersial.',
};

function Card({ item, reload }: { item: Item; reload: () => void }) {
  const [form, setForm] = useState({ key: '', limits: item.limits, safety: item.safety, resetDay: item.resetDay, commercial: item.commercial });
  const [note, setNote] = useState('');

  async function save() {
    setNote('');
    try {
      await api('/api/platforms', { method: 'PUT', body: { platform: item.platform, ...form } });
      setForm((f) => ({ ...f, key: '' }));
      setNote('Tersimpan.');
      reload();
    } catch (e) {
      setNote((e as Error).message);
    }
  }

  return (
    <section className="card" data-testid={`platform-${item.platform}`}>
      <h2>{NAMES[item.platform]}</h2>
      <p className="muted">{GUIDES[item.platform]}</p>
      {item.keyStatus === 'rejected' && <p className="error">API key ditolak platform. Simpan key baru.</p>}
      <label>
        API key
        <input type="password" autoComplete="off" value={form.key} placeholder={item.hasKey ? 'Sudah tersimpan — isi untuk mengganti' : ''} onChange={(e) => setForm({ ...form, key: e.target.value })} />
      </label>
      <div className="row">
        {Object.entries(form.limits).map(([bucket, limit]) => (
          <label key={bucket}>
            Kuota {bucket === 'default' ? 'per bulan' : bucket}
            <input type="number" min={0} value={limit} onChange={(e) => setForm({ ...form, limits: { ...form.limits, [bucket]: Number(e.target.value) } })} />
          </label>
        ))}
      </div>
      <div className="row">
        {item.platform !== 'google' && (
          <label>Tanggal reset (1–28)<input type="number" min={1} max={28} value={form.resetDay} onChange={(e) => setForm({ ...form, resetDay: Number(e.target.value) })} /></label>
        )}
        <label>Batas aman (%)<input type="number" min={1} max={100} value={Math.round(form.safety * 100)} onChange={(e) => setForm({ ...form, safety: Number(e.target.value) / 100 })} /></label>
      </div>
      <label className="inline">
        <input type="checkbox" checked={form.commercial} onChange={(e) => setForm({ ...form, commercial: e.target.checked })} />
        Paket ini boleh untuk komersial
      </label>
      <div className="row">
        <button onClick={save}>Simpan</button>
        {item.hasKey && (
          <button
            className="plain"
            onClick={() => confirm(`Hapus API key ${NAMES[item.platform]}?`) && api(`/api/platforms?platform=${item.platform}`, { method: 'DELETE' }).then(() => { setNote('Key dihapus.'); reload(); })}
          >
            Hapus key
          </button>
        )}
      </div>
      {note && <p role="status">{note}</p>}
      {item.hasKey && item.usage.map((u) => (
        <div key={u.bucket} className="muted">
          {u.bucket === 'default' ? 'Sisa' : `Sisa ${u.bucket}`}: {number(Math.max(u.cap - u.used, 0))} dari {number(u.cap)}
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
      <h2>Token API</h2>
      <p className="muted">Untuk aplikasi lain: POST /v1/audio/speech dengan header Authorization: Bearer (token), isi {'{"voice": "nama profil", "input": "naskah"}'}.</p>
      <div className="row">
        <button onClick={() => api('/api/tokens', { method: 'POST' }).then((d) => { setToken(d.token); setNote('Salin sekarang; token tidak ditampilkan lagi.'); })}>Buat token</button>
        <button className="plain" onClick={() => confirm('Cabut semua token?') && api('/api/tokens', { method: 'DELETE' }).then(() => { setToken(''); setNote('Semua token dicabut.'); })}>Cabut semua</button>
      </div>
      {token && <input readOnly aria-label="Token API" value={token} onFocus={(e) => e.target.select()} />}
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
      <h1>Platform</h1>
      <p className="muted">Sisa kuota dicatat oleh aplikasi ini. Pemakaian di luar aplikasi ini tidak terhitung, kecuali platformnya melaporkan pemakaian. Angka kuota bawaan perlu Anda cocokkan dengan halaman resmi platform.</p>
      {items.map((item) => <Card key={item.platform} item={item} reload={load} />)}
      <ApiToken />
    </>
  );
}
