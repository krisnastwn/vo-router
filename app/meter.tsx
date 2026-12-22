import { number } from './client';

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
