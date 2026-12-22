'use client';
import { useEffect, useState } from 'react';
import type { Skip } from '@/lib/router';
import { api, describeSkip, platformName, number } from '../client';

type Item = { id: string; platform: string; account: string | null; units: number; skips: Skip[]; createdAt: string; hasAudio: boolean };

export default function History() {
  const [items, setItems] = useState<Item[] | null>(null);
  useEffect(() => { api('/api/history').then((d) => setItems(d.items)).catch(() => {}); }, []);

  return (
    <>
      <h1>History</h1>
      <p className="muted">Audio files are kept for 7 days.</p>
      {items?.length === 0 && <p>No voice-overs yet.</p>}
      <ul>
        {items?.map((item) => (
          <li className="card stack" key={item.id}>
            <strong>{platformName(item.platform)}{item.account ? ` · ${item.account}` : ''}</strong> <span className="muted">{number(item.units)} characters · {new Date(item.createdAt).toLocaleString('en-US')}</span>
            {item.skips.map((s, i) => <div key={i} className="muted">Skipped — {describeSkip(s)}</div>)}
            {item.hasAudio ? (
              <>
                <audio controls preload="none" src={`/api/audio/${item.id}`} />
                <a href={`/api/audio/${item.id}`} download="vo.mp3">Download MP3</a>
              </>
            ) : <div className="muted">Audio has been deleted.</div>}
          </li>
        ))}
      </ul>
    </>
  );
}
