import { deleteAccount, getAccount, saveAccount } from '@/lib/accounts';
import { PLATFORMS } from '@/lib/connectors';
import type { Platform } from '@/lib/connectors/types';
import { getUsed, periodFor } from '@/lib/quota';
import { db, deps } from '@/lib/server';
import { body, handler, HttpError, requireUser } from '@/lib/session';

export const GET = handler(async (req) => {
  const userId = await requireUser(req);
  const store = await db();
  const { conns } = deps();
  const platforms = await Promise.all(
    PLATFORMS.map(async (platform) => {
      const account = await getAccount(store, userId, platform);
      const limits = { ...conns[platform].defaultLimits, ...account?.limits };
      const safety = account?.safety ?? 0.9;
      const resetDay = account?.resetDay ?? 1;
      const start = periodFor(platform, new Date(), resetDay);
      const usage = await Promise.all(
        Object.entries(limits).map(async ([bucket, limit]) => ({
          bucket,
          used: await getUsed(store, { userId, platform, bucket, periodStart: start }),
          cap: Math.floor(limit * safety),
        })),
      );
      return {
        platform, hasKey: !!account, keyStatus: account?.keyStatus ?? 'ok', limits, safety, resetDay,
        commercial: account?.commercial ?? platform === 'google', usage,
      };
    }),
  );
  return Response.json({ platforms });
});

export const PUT = handler(async (req) => {
  const userId = await requireUser(req);
  const data = await body(req);
  if (!PLATFORMS.includes(data.platform)) throw new HttpError(400, 'Platform tidak dikenal');
  const known = Object.keys(deps().conns[data.platform as Platform].defaultLimits);
  const limits = Object.fromEntries(known.filter((b) => data.limits?.[b] !== undefined).map((b) => [b, Number(data.limits[b])]));
  await saveAccount(await db(), userId, data.platform, {
    key: typeof data.key === 'string' && data.key.trim() ? data.key.trim() : undefined,
    limits, safety: Number(data.safety), resetDay: Number(data.resetDay), commercial: data.commercial === true,
  });
  return Response.json({ ok: true });
});

export const DELETE = handler(async (req) => {
  const userId = await requireUser(req);
  const platform = new URL(req.url).searchParams.get('platform') as Platform;
  if (!PLATFORMS.includes(platform)) throw new HttpError(400, 'Platform tidak dikenal');
  await deleteAccount(await db(), userId, platform);
  return Response.json({ ok: true });
});
