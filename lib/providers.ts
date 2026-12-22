import { openaiConnector, type ProviderConfig } from './connectors/openai';
import type { CustomPlatform } from './connectors/types';
import type { Db } from './db';
import type { Connectors } from './router';
import { assertAllowed } from './safeFetch';

const MAX_PROVIDERS = 10;

export async function listProviders(db: Db, userId: string): Promise<ProviderConfig[]> {
  const { rows } = await db.query('SELECT * FROM custom_providers WHERE user_id = $1 ORDER BY name', [userId]);
  return rows.map((r) => ({ id: r.id, name: r.name, baseUrl: r.base_url, model: r.model, voices: r.voices, maxChars: r.max_chars }));
}

/** The built-in platforms plus the ones this user added. */
export async function withCustom(db: Db, userId: string, conns: Connectors): Promise<Connectors> {
  const custom = (await listProviders(db, userId)).map((config) => [config.id, openaiConnector(config)]);
  return { ...conns, ...Object.fromEntries(custom) };
}

type Input = { id?: string; name?: string; baseUrl?: string; model?: string; voices?: string; maxChars?: number };

/** Creates a platform, or changes it when `id` is given. The id comes from the first name and stays. */
export async function saveProvider(db: Db, userId: string, input: Input): Promise<CustomPlatform> {
  const existing = await listProviders(db, userId);
  const old = existing.find((p) => p.id === input.id);
  if (input.id && !old) throw new Error('Platform not found');
  const name = (old?.name ?? input.name ?? '').trim();
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  if (!slug || name.length > 30) throw new Error('A platform name of letters or numbers is required (30 characters at most)');
  const id: CustomPlatform = old?.id ?? `custom-${slug}`;
  if (!old && existing.some((p) => p.id === id)) throw new Error('A platform with this name already exists');
  if (!old && existing.length >= MAX_PROVIDERS) throw new Error(`At most ${MAX_PROVIDERS} platforms can be added`);

  const baseUrl = (input.baseUrl ?? '').trim().replace(/\/+$/, '').replace(/\/audio\/speech$/, '');
  const model = (input.model ?? '').trim();
  const voices = [...new Set((input.voices ?? '').split(',').map((v) => v.trim()).filter(Boolean))];
  const maxChars = input.maxChars ?? 4000;
  if (!URL.canParse(baseUrl)) throw new Error('A base URL such as https://api.example.com/v1 is required');
  if (!model || model.length > 100) throw new Error('A model name is required');
  if (!voices.length || voices.length > 50 || voices.some((v) => v.length > 100)) throw new Error('List at least one voice name (50 at most)');
  if (!Number.isInteger(maxChars) || maxChars < 100 || maxChars > 10_000) throw new Error('Characters per request must be between 100 and 10,000');
  await assertAllowed(baseUrl);

  await db.query(
    `INSERT INTO custom_providers (user_id, id, name, base_url, model, voices, max_chars) VALUES ($1, $2, $3, $4, $5, $6, $7)
     ON CONFLICT (user_id, id) DO UPDATE SET base_url = $4, model = $5, voices = $6, max_chars = $7`,
    [userId, id, name, baseUrl, model, JSON.stringify(voices), maxChars],
  );
  return id;
}

/** Removes the platform and its keys. Usage records stay, so re-adding it does not reset the quota. */
export async function deleteProvider(db: Db, userId: string, id: string): Promise<void> {
  await db.query('DELETE FROM platform_accounts WHERE user_id = $1 AND platform = $2 AND platform IN (SELECT id FROM custom_providers WHERE user_id = $1)', [userId, id]);
  await db.query('DELETE FROM custom_providers WHERE user_id = $1 AND id = $2', [userId, id]);
}
