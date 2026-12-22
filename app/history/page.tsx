'use client';
import { useEffect, useState } from 'react';
import type { Skip } from '@/lib/router';
import { api, describeSkip, NAMES, number } from '../client';

type Item = { id: string; platform: string; units: number; skips: Skip[]; createdAt: string; hasAudio: boolean };

export default function History() {
  const [items, setItems] = useState<Item[] | null>(null);
  useEffect(() => { api('/api/history').then((d) => setItems(d.items)).catch(() => {}); }, []);

  return (
    <>
      <h1>Riwayat</h1>
      <p className="muted">File audio disimpan 7 hari.</p>
      {items?.length === 0 && <p>Belum ada VO.</p>}
      <ul>
        {items?.map((item) => (
          <li className="card" key={item.id}>
            <strong>{NAMES[item.platform]}</strong> <span className="muted">{number(item.units)} karakter · {new Date(item.createdAt).toLocaleString('id-ID')}</span>
            {item.skips.map((s) => <div key={s.platform} className="muted">Dilewati — {describeSkip(s)}</div>)}
            {item.hasAudio ? (
              <>
                <audio controls preload="none" src={`/api/audio/${item.id}`} />
                <a href={`/api/audio/${item.id}`} download="vo.mp3">Unduh MP3</a>
              </>
            ) : <div className="muted">Audio sudah dihapus.</div>}
          </li>
        ))}
      </ul>
    </>
  );
}
