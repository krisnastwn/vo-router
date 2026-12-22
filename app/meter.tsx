'use client';
import { useState } from 'react';
import { bucketName, number } from './client';

export type Usage = { bucket: string; used: number; cap: number; models?: { model: string; used: number }[] };


/** Remaining quota: green, then amber below 30%, red below 10%. */
export function Meter({ label, used, cap }: { label: string; used: number; cap: number }) {
  const left = Math.max(cap - used, 0);
  const share = cap ? left / cap : 0;
  return (
    <div className="meter-row">
      <div className="meter-text"><span>{label}</span><span>{number(left)} of {number(cap)} left</span></div>
      <div className="meter" role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={cap} aria-valuenow={left}>
        <span className={share < 0.1 ? 'bad' : share < 0.3 ? 'warn' : 'ok'} style={{ width: `${share * 100}%` }} />
      </div>
    </div>
  );
}

/** A button that opens the per-model table. Nothing for platforms with a single quota. */
export function ModelDetails({ usage }: { usage: Usage[] }) {
  const [open, setOpen] = useState(false);
  if (usage.length < 2) return null;
  const rows = usage.flatMap((u) => (u.models ?? [{ model: u.bucket, used: u.used }]).map((m) => ({ ...m, pool: u })));
  return (
    <div className="stack">
      <div><button className="plain" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? 'Hide details' : 'Details'}</button></div>
      {open && (
        <table className="models">
          <thead><tr><th>Model</th><th>Used</th><th>Left</th></tr></thead>
          <tbody>
            {rows.map(({ model, used, pool }) => (
              <tr key={model}>
                <td>{bucketName(model)}{pool.models && <span className="muted"> (shared)</span>}</td>
                <td>{number(used)}</td>
                <td>{number(Math.max(pool.cap - pool.used, 0))}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
