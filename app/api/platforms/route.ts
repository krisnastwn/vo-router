import { deleteAccount, listAccounts, moveAccount, saveAccount } from '@/lib/accounts';
import { PLATFORMS } from '@/lib/connectors';
import type { Platform } from '@/lib/connectors/types';
import { getUsed, periodFor } from '@/lib/quota';
import { db, deps } from '@/lib/server';
import { body, handler, HttpError, requireUser } from '@/lib/session';

function platformOf(value: unknown): Platform {
  if (!PLATFORMS.includes(value as Platform)) throw new HttpError(400, 'Unknown platform');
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
  const { conns } = deps();
  const platforms = await Promise.all(
    PLATFORMS.map(async (platform) => {
      const defaults = { limits: conns[platform].defaultLimits, safety: 0.9, resetDay: 1, commercial: platform === 'google' };
      const accounts = await Promise.all(
        (await listAccounts(store, userId, platform)).map(async ({ key: _key, ...account }) => {
          const limits = { ...defaults.limits, ...account.limits };
          const periodStart = periodFor(platform, new Date(), account.resetDay);
          const usage = await Promise.all(
            Object.entries(limits).map(async ([bucket, limit]) => {
              const used = (name: string) => getUsed(store, { userId, platform, slot: account.slot, bucket: name, periodStart });
              const models = conns[platform].shared?.[bucket];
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
      return { platform, multi: platform !== 'google', hasKey: accounts.length > 0, defaults, accounts };
    }),
  );
  return Response.json({ platforms });
});

export const PUT = handler(async (req) => {
  const userId = await requireUser(req);
  const data = await body(req);
  const platform = platformOf(data.platform);
  const known = Object.keys(deps().conns[platform].defaultLimits);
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
  await moveAccount(await db(), userId, platformOf(data.platform), slotOf(data.slot), data.move);
  return Response.json({ ok: true });
});

export const DELETE = handler(async (req) => {
  const userId = await requireUser(req);
  const query = new URL(req.url).searchParams;
  await deleteAccount(await db(), userId, platformOf(query.get('platform')), slotOf(query.get('slot')));
  return Response.json({ ok: true });
});
