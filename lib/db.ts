import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import pg from 'pg';

export type Db = { query<R = any>(sql: string, params?: unknown[]): Promise<{ rows: R[] }> };

export async function migrate(db: Db): Promise<void> {
  const schema = readFileSync(join(process.cwd(), 'lib/schema.sql'), 'utf8');
  for (const statement of schema.split(';')) {
    if (statement.trim()) await db.query(statement);
  }
}

let pool: Db | undefined;

export function getDb(): Db {
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL belum diisi');
  pool ??= new pg.Pool({ connectionString: process.env.DATABASE_URL }) as unknown as Db;
  return pool;
}
