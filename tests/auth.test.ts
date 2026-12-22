import { expect, it } from 'vitest';
import { createApiToken, login, register, userFromApiToken, userFromSession } from '../lib/auth';
import { decryptSecret, encryptSecret } from '../lib/crypto';
import { testDb } from './helpers';

it('enkripsi hanya bisa dibuka dengan aad yang sama', () => {
  const blob = encryptSecret('sk-123', 'u1:google');
  expect(blob).not.toContain('sk-123');
  expect(decryptSecret(blob, 'u1:google')).toBe('sk-123');
  expect(() => decryptSecret(blob, 'u2:google')).toThrow();
});

it('login, sesi, dan token API', async () => {
  const db = await testDb();
  const id = await register(db, 'a@x.test', 'rahasia-123');
  expect(await login(db, 'a@x.test', 'salah')).toBeNull();
  const s = await login(db, 'a@x.test', 'rahasia-123');
  expect(await userFromSession(db, s!)).toBe(id);
  const t = await createApiToken(db, id);
  expect(await userFromApiToken(db, t)).toBe(id);
});

it('menolak password pendek dan email ganda', async () => {
  const db = await testDb();
  await expect(register(db, 'a@x.test', 'pendek')).rejects.toThrow('minimal 8');
  await register(db, 'a@x.test', 'rahasia-123');
  await expect(register(db, 'A@x.test', 'rahasia-123')).rejects.toThrow('sudah terdaftar');
});
