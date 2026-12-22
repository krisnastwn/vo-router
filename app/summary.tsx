'use client';
import { useEffect, useState } from 'react';
import { api, bucketName, platformName, number } from './client';
import { Meter, ModelDetails, type Usage } from './meter';
type Item = { platform: string; accounts: { label: string; keyStatus: string; usage: Usage[] }[] };

export function Summary({ refresh }: { refresh: unknown }) {
  const [items, setItems] = useState<Item[] | null>(null);
  useEffect(() => { api('/api/platforms').then((d) => setItems(d.platforms)).catch(() => {}); }, [refresh]);
  if (!items) return null;

  return (
    <div className="tiles">
      {items.map(({ platform, accounts }) => {
        const usable = accounts.filter((a) => a.keyStatus === 'ok');
        const buckets = [...new Set(usable.flatMap((a) => a.usage.map((u) => u.bucket)))];
        const totals = buckets.map((bucket) => {
          const rows = usable.flatMap((a) => a.usage.filter((u) => u.bucket === bucket));
          const total = rows.reduce((sum, u) => ({ used: sum.used + Math.min(u.used, u.cap), cap: sum.cap + u.cap }), { used: 0, cap: 0 });
          const models = rows[0].models?.map(({ model }, i) => ({ model, used: rows.reduce((sum, u) => sum + u.models![i].used, 0) }));
          return { bucket, ...total, models };
        });
        return (
          <section className="card tile" key={platform}>
            <h2>{platformName(platform)}</h2>
            {!usable.length && <p className="muted">{accounts.length ? 'API key rejected.' : 'Not set up.'} <a href="/platforms">{accounts.length ? 'Fix' : 'Set up'}</a></p>}
            {totals.map((t) => <Meter key={t.bucket} label={bucketName(t.bucket)} used={t.used} cap={t.cap} />)}
            <ModelDetails usage={totals} />
            {usable.length > 1 && (
              <p className="muted">
                {usable.length} accounts. One voice-over fits at most {number(Math.max(...usable.map((a) => Math.max(a.usage[0].cap - a.usage[0].used, 0))))} characters.
              </p>
            )}
          </section>
        );
      })}
    </div>
  );
}
