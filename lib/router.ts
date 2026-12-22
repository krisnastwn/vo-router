import { listAccounts, setKeyStatus, type NamedAccount } from './accounts';
import { chunkText } from './chunk';
import { ProviderError, type Connector, type Lang, type Platform } from './connectors/types';
import type { Db } from './db';
import type { Expression } from './expressions';
import { withCustom } from './providers';
import { exhaust, getUsed, periodFor, release, reserve, syncUsed, tally, type QuotaKey } from './quota';

export type Candidate = { platform: Platform; voiceId: string };
export type SkipReason = 'no_key' | 'key_rejected' | 'non_commercial' | 'unsupported_voice' | 'insufficient' | 'failed';
/** `account` is set only when the platform has more than one account. */
export type Skip = { platform: Platform; reason: SkipReason; short?: number; account?: string };
/** The profile's voices, or only the one on the platform the user picked. */
export const only = (candidates: Candidate[], platform?: Platform) => (platform ? candidates.filter((c) => c.platform === platform) : candidates);
export type RouteInput = { userId: string; text: string; lang: Lang; candidates: Candidate[]; commercial: boolean; now: Date; expression?: Expression };
export type Connectors = Record<Platform, Connector>;

type Ready = { connector: Connector; account: NamedAccount; name?: string; key: QuotaKey; cap: number; units: number; remaining: number };

/** Every account of every candidate platform, in the order they should be tried. */
async function* attempts(db: Db, builtIn: Connectors, input: RouteInput) {
  const conns = await withCustom(db, input.userId, builtIn);
  for (const candidate of input.candidates) {
    const accounts = await listAccounts(db, input.userId, candidate.platform);
    if (!accounts.length) yield { candidate, ready: { platform: candidate.platform, reason: 'no_key' } as Skip };
    for (const account of accounts) {
      yield { candidate, ready: await check(db, conns, input, candidate, account, accounts.length > 1 ? account.label : undefined) };
    }
  }
}

async function check(db: Db, conns: Connectors, input: RouteInput, c: Candidate, account: NamedAccount, name?: string): Promise<Ready | Skip> {
  const named = name ? { account: name } : {};
  const skip = (reason: SkipReason, short?: number): Skip => ({ platform: c.platform, ...named, reason, ...(short ? { short } : {}) });
  const connector = conns[c.platform];
  if (!connector) return skip('no_key');
  if (account.keyStatus === 'rejected') return skip('key_rejected');
  if (input.commercial && !account.commercial) return skip('non_commercial');
  const bucket = connector.bucketFor(c.voiceId);
  if (!bucket) return skip('unsupported_voice');

  const limit = account.limits[bucket] ?? connector.defaultLimits[bucket] ?? 0;
  const cap = Math.floor(limit * account.safety);
  const key: QuotaKey = { userId: input.userId, platform: c.platform, slot: account.slot, bucket, periodStart: periodFor(c.platform, input.now, account.resetDay) };
  const usage = await connector.usage?.(account.key).catch(() => undefined);
  const reported = usage?.used ?? (usage?.remaining === undefined ? undefined : limit - usage.remaining);
  if (reported !== undefined && reported > 0) await syncUsed(db, key, reported);

  const units = connector.cost(input.text);
  const remaining = Math.max(cap - (await getUsed(db, key)), 0);
  if (units > remaining) return skip('insufficient', units - remaining);
  return { connector, account, name, key, cap, units, remaining };
}

export async function preview(db: Db, conns: Connectors, input: RouteInput) {
  const skips: Skip[] = [];
  for await (const { candidate, ready } of attempts(db, conns, input)) {
    if ('reason' in ready) skips.push(ready);
    else return { chosen: candidate as Candidate | null, account: ready.name, units: ready.units, remaining: ready.remaining as number | undefined, skips };
  }
  const units = [...input.text].length;
  return { chosen: null as Candidate | null, account: undefined as string | undefined, units, remaining: undefined as number | undefined, skips };
}

export async function route(db: Db, conns: Connectors, input: RouteInput): Promise<
  | { ok: true; used: Candidate; account?: string; units: number; chunks: Buffer[]; skips: Skip[] }
  | { ok: false; units: number; skips: Skip[] }
> {
  const skips: Skip[] = [];
  for await (const { candidate, ready } of attempts(db, conns, input)) {
    if ('reason' in ready) {
      skips.push(ready);
      continue;
    }
    const { connector, account, name, key, cap, units } = ready;
    const named = name ? { account: name } : {};
    if (!(await reserve(db, key, units, cap))) {
      skips.push({ platform: candidate.platform, ...named, reason: 'insufficient' });
      continue;
    }
    const chunks: Buffer[] = [];
    let billed = 0;
    let current = '';
    const model = connector.modelFor?.(candidate.voiceId);
    const countModel = async () => {
      if (model && model !== key.bucket && billed > 0) await tally(db, { ...key, bucket: model }, billed);
    };
    try {
      for (current of chunkText(input.text, connector.maxChunk.size, connector.maxChunk.measure)) {
        chunks.push(await connector.synthesize(account.key, { text: current, voiceId: candidate.voiceId, lang: input.lang, expression: input.expression }));
        billed += connector.cost(current);
      }
      await countModel();
      return { ok: true, used: candidate, ...named, units, chunks, skips };
    } catch (error) {
      if (!(error instanceof ProviderError)) {
        await release(db, key, units - billed);
        await countModel();
        throw error;
      }
      // A failed chunk counts as billed only when the cause is unclear.
      if (error.kind === 'other') billed += connector.cost(current);
      await release(db, key, units - billed);
      await countModel();
      if (error.kind === 'auth') await setKeyStatus(db, input.userId, candidate.platform, 'rejected', account.slot);
      if (error.kind === 'quota') await exhaust(db, key, cap);
      skips.push({ platform: candidate.platform, ...named, reason: 'failed' });
    }
  }
  return { ok: false, units: [...input.text].length, skips };
}
