import { joinAndNormalize } from './audio';
import { connectors } from './connectors';
import { getDb, migrate, type Db } from './db';
import { fakeConnectors } from './fakeProviders';
import type { Deps } from './generate';

function fakeMode(): boolean {
  if (process.env.FAKE_PROVIDERS !== '1') return false;
  if (process.env.NODE_ENV === 'production' && process.env.E2E !== '1') throw new Error('FAKE_PROVIDERS tidak boleh dipakai di produksi');
  return true;
}

const cache = globalThis as unknown as { voDb?: Promise<Db> };

export function db(): Promise<Db> {
  cache.voDb ??= (async () => {
    let instance: Db;
    if (fakeMode() && !process.env.DATABASE_URL) {
      const { PGlite } = await import('@electric-sql/pglite');
      instance = new PGlite() as unknown as Db;
    } else {
      instance = getDb();
    }
    await migrate(instance);
    return instance;
  })().catch((error) => {
    cache.voDb = undefined;
    throw error;
  });
  return cache.voDb;
}

export function deps(): Deps {
  return { conns: fakeMode() ? fakeConnectors() : connectors(), join: joinAndNormalize };
}
