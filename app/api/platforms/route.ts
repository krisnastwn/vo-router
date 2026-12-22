import { deleteAccount, listAccounts, moveAccount, saveAccount } from '@/lib/accounts';
import { PLATFORMS } from '@/lib/connectors';
import type { Platform } from '@/lib/connectors/types';
import { listProviders, withCustom } from '@/lib/providers';
import { getUsed, periodFor } from '@/lib/quota';
import { db, deps } from '@/lib/server';
import { body, handler, HttpError, requireUser } from '@/lib/session';

async function platformOf(userId: string, value: unknown): Promise<Platform> {
  const known: string[] = [...PLATFORMS, ...(await listProviders(await db(), userId)).map((p) => p.id)];
  if (!known.includes(value as string)) throw new HttpError(400, 'Unknown platform');
  return value as Platform;
}

function slotOf(value: unknown): number {
  const slot = Number(value ?? 1);
  if (!Number.isInteger(slot) || slot < 1) throw new HttpError(400, 'Invalid account');
  return slot;
}

export const GET = handler(async (req) => {
  const userId = await requireUser(req);
  const store = await db();
  const providers = await listProviders(store, userId);
  const conns = await withCustom(store, userId, deps().conns);
  const platforms = await Promise.all(
    [...PLATFORMS, ...providers.map((p) => p.id)].map(async (platform) => {
      const conn = conns[platform]!;
      const defaults = { limits: conn.defaultLimits, safety: 0.9, resetDay: 1, commercial: platform === 'google' };
      const accounts = await Promise.all(
        (await listAccounts(store, userId, platform)).map(async ({ key: _key, ...account }) => {
          const limits = { ...defaults.limits, ...account.limits };
          const periodStart = periodFor(platform, new Date(), account.resetDay);
          const usage = await Promise.all(
            Object.entries(limits).map(async ([bucket, limit]) => {
              const used = (name: string) => getUsed(store, { userId, platform, slot: account.slot, bucket: name, periodStart });
              const models = conn.shared?.[bucket];
              return {
                bucket,
                used: await used(bucket),
                cap: Math.floor(limit * account.safety),
                ...(models ? { models: await Promise.all(models.map(async (model) => ({ model, used: await used(model) }))) } : {}),
              };
            }),
          );
          return { ...account, limits, usage };
        }),
      );
      return { platform, multi: platform !== 'google', hasKey: accounts.length > 0, defaults, accounts, custom: providers.find((p) => p.id === platform) };
    }),
  );
  return Response.json({ platforms });
});

export const PUT = handler(async (req) => {
  const userId = await requireUser(req);
  const data = await body(req);
  const platform = await platformOf(userId, data.platform);
  const known = Object.keys((await withCustom(await db(), userId, deps().conns))[platform]!.defaultLimits);
  const limits = Object.fromEntries(known.filter((b) => data.limits?.[b] !== undefined).map((b) => [b, Number(data.limits[b])]));
  const slot = await saveAccount(await db(), userId, platform, {
    slot: data.slot === 'new' ? 'new' : slotOf(data.slot),
    label: typeof data.label === 'string' ? data.label : undefined,
    key: typeof data.key === 'string' && data.key.trim() ? data.key.trim() : undefined,
    limits, safety: Number(data.safety), resetDay: Number(data.resetDay), commercial: data.commercial === true,
  });
  return Response.json({ ok: true, slot });
});

export const PATCH = handler(async (req) => {
  const userId = await requireUser(req);
  const data = await body(req);
  if (data.move !== 1 && data.move !== -1) throw new HttpError(400, 'Invalid move');
  await moveAccount(await db(), userId, await platformOf(userId, data.platform), slotOf(data.slot), data.move);
  return Response.json({ ok: true });
});

export const DELETE = handler(async (req) => {
  const userId = await requireUser(req);
  const query = new URL(req.url).searchParams;
  await deleteAccount(await db(), userId, await platformOf(userId, query.get('platform')), slotOf(query.get('slot')));
  return Response.json({ ok: true });
});
