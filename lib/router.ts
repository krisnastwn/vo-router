import { getAccount, setKeyStatus, type Account } from './accounts';
import { chunkText } from './chunk';
import { ProviderError, type Connector, type Lang, type Platform } from './connectors/types';
import type { Db } from './db';
import { exhaust, getUsed, periodFor, release, reserve, syncUsed, type QuotaKey } from './quota';

export type Candidate = { platform: Platform; voiceId: string };
export type SkipReason = 'no_key' | 'key_rejected' | 'non_commercial' | 'unsupported_voice' | 'insufficient' | 'failed';
export type Skip = { platform: Platform; reason: SkipReason; short?: number };
export type RouteInput = { userId: string; text: string; lang: Lang; candidates: Candidate[]; commercial: boolean; now: Date };
export type Connectors = Record<Platform, Connector>;

type Ready = { connector: Connector; account: Account; key: QuotaKey; cap: number; units: number; remaining: number };

async function check(db: Db, conns: Connectors, input: RouteInput, c: Candidate): Promise<Ready | Skip> {
  const skip = (reason: SkipReason, short?: number): Skip => ({ platform: c.platform, reason, ...(short ? { short } : {}) });
  const connector = conns[c.platform];
  const account = await getAccount(db, input.userId, c.platform);
  if (!account) return skip('no_key');
  if (account.keyStatus === 'rejected') return skip('key_rejected');
  if (input.commercial && !account.commercial) return skip('non_commercial');
  const bucket = connector.bucketFor(c.voiceId);
  if (!bucket) return skip('unsupported_voice');

  const limit = account.limits[bucket] ?? connector.defaultLimits[bucket] ?? 0;
  const cap = Math.floor(limit * account.safety);
  const key: QuotaKey = { userId: input.userId, platform: c.platform, bucket, periodStart: periodFor(c.platform, input.now, account.resetDay) };
  const usage = await connector.usage?.(account.key).catch(() => undefined);
  const reported = usage?.used ?? (usage?.remaining === undefined ? undefined : limit - usage.remaining);
  if (reported !== undefined && reported > 0) await syncUsed(db, key, reported);

  const units = connector.cost(input.text);
  const remaining = Math.max(cap - (await getUsed(db, key)), 0);
  if (units > remaining) return skip('insufficient', units - remaining);
  return { connector, account, key, cap, units, remaining };
}

export async function preview(db: Db, conns: Connectors, input: RouteInput) {
  const skips: Skip[] = [];
  for (const candidate of input.candidates) {
    const ready = await check(db, conns, input, candidate);
    if ('reason' in ready) skips.push(ready);
    else return { chosen: candidate as Candidate | null, units: ready.units, remaining: ready.remaining as number | undefined, skips };
  }
  const units = [...input.text].length;
  return { chosen: null as Candidate | null, units, remaining: undefined as number | undefined, skips };
}

export async function route(db: Db, conns: Connectors, input: RouteInput): Promise<
  | { ok: true; used: Candidate; units: number; chunks: Buffer[]; skips: Skip[] }
  | { ok: false; units: number; skips: Skip[] }
> {
  const skips: Skip[] = [];
  for (const candidate of input.candidates) {
    const ready = await check(db, conns, input, candidate);
    if ('reason' in ready) {
      skips.push(ready);
      continue;
    }
    const { connector, account, key, cap, units } = ready;
    if (!(await reserve(db, key, units, cap))) {
      skips.push({ platform: candidate.platform, reason: 'insufficient' });
      continue;
    }
    const chunks: Buffer[] = [];
    let billed = 0;
    let current = '';
    try {
      for (current of chunkText(input.text, connector.maxChunk.size, connector.maxChunk.measure)) {
        chunks.push(await connector.synthesize(account.key, { text: current, voiceId: candidate.voiceId, lang: input.lang }));
        billed += connector.cost(current);
      }
      return { ok: true, used: candidate, units, chunks, skips };
    } catch (error) {
      if (!(error instanceof ProviderError)) {
        await release(db, key, units - billed);
        throw error;
      }
      // Potongan yang gagal hanya dianggap tertagih bila sebabnya tidak jelas.
      if (error.kind === 'other') billed += connector.cost(current);
      await release(db, key, units - billed);
      if (error.kind === 'auth') await setKeyStatus(db, input.userId, candidate.platform, 'rejected');
      if (error.kind === 'quota') await exhaust(db, key, cap);
      skips.push({ platform: candidate.platform, reason: 'failed' });
    }
  }
  return { ok: false, units: [...input.text].length, skips };
}
