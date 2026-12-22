import { PGlite } from '@electric-sql/pglite';
import { migrate, type Db } from '../lib/db';

export async function testDb(): Promise<Db> {
  const db = new PGlite() as unknown as Db;
  await migrate(db);
  return db;
}
