import { expect, it } from 'vitest';
import { createApiToken, login, register, userFromApiToken, userFromSession } from '../lib/auth';
import { decryptSecret, encryptSecret } from '../lib/crypto';
import { testDb } from './helpers';

it('decrypts only with the same aad', () => {
  const blob = encryptSecret('sk-123', 'u1:google');
  expect(blob).not.toContain('sk-123');
  expect(decryptSecret(blob, 'u1:google')).toBe('sk-123');
  expect(() => decryptSecret(blob, 'u2:google')).toThrow();
});

it('login, sessions and API tokens', async () => {
  const db = await testDb();
  const id = await register(db, 'a@x.test', 'secret-123');
  expect(await login(db, 'a@x.test', 'wrong')).toBeNull();
  const s = await login(db, 'a@x.test', 'secret-123');
  expect(await userFromSession(db, s!)).toBe(id);
  const t = await createApiToken(db, id);
  expect(await userFromApiToken(db, t)).toBe(id);
});

it('rejects short passwords and duplicate emails', async () => {
  const db = await testDb();
  await expect(register(db, 'a@x.test', 'short')).rejects.toThrow('at least 8');
  await register(db, 'a@x.test', 'secret-123');
  await expect(register(db, 'A@x.test', 'secret-123')).rejects.toThrow('already registered');
});
