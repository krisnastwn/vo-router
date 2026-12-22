# VO Router Tahap 1 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Web untuk generate VO Indonesia/Inggris dengan API key milik pengguna di Google, Cartesia, dan ElevenLabs, dengan hitungan kuota dan pindah platform otomatis.

**Architecture:** Satu aplikasi Next.js. Logika (kuota, routing, konektor, audio) ada di `lib/` tanpa ketergantungan pada Next, menerima `Db` dan konektor sebagai parameter sehingga bisa diuji dengan PGlite dan konektor tiruan. Route dan halaman hanya lapisan tipis.

**Tech Stack:** Node 22, Next.js 16 (App Router), TypeScript strict, Postgres lewat `pg` 8 (bisa Supabase), `@electric-sql/pglite` untuk tes, `vitest`, ffmpeg sistem.

**Spec:** `docs/superpowers/specs/2026-12-22-vo-router-design.md`

## Global Constraints

- Project di `/home/user/vo-router`; semua path di bawah relatif ke sana.
- Bahasa: hanya `id` dan `en`. Teks antarmuka berbahasa Indonesia.
- Satu VO = satu platform dan satu suara. Naskah tidak dibagi ke beberapa platform.
- Batas aman bawaan `0.9` dari kuota yang diisi pengguna.
- Satu key per platform per pengguna. API key terenkripsi, tidak pernah dikirim ke browser, tidak masuk log.
- File hasil disimpan 7 hari. Keluaran MP3.
- Panjang naskah maksimum 20.000 karakter per permintaan.
- Tes tidak pernah memanggil platform asli (`fetch` diinjeksi).
- Env: `DATABASE_URL`, `ENCRYPTION_KEY` (32 byte, base64).

## Keputusan di luar spec

- Login dibuat sendiri (email + password, scrypt) dan file audio disimpan di Postgres, supaya jalan di Postgres mana pun.
- Kuota Google dicatat per jenis suara (Standard, WaveNet, Neural2, Chirp3-HD, Studio), karena jatahnya terpisah. Suara di luar lima jenis itu ditolak (Gemini-TTS tidak punya jatah gratis).
- Azure, Deepgram, Gemini, Fish Audio: rencana terpisah.

## Review Focus

1. Naskah kosong, hanya spasi, atau lebih dari 20.000 karakter: ditolak dengan pesan, kuota tidak tersentuh (Task 7).
2. Naskah tanpa spasi/tanda baca yang panjang, atau berisi emoji: terpotong di bawah batas tanpa merusak karakter (Task 3).
3. Dua permintaan bersamaan mendekati batas: hanya yang muat yang jalan (Task 2).
4. Pergantian periode: `resetDay` sesudah tanggal hari ini berarti periode mulai bulan lalu (Task 2).
5. Suara di profil sudah dihapus di platform: lanjut ke pasangan berikutnya (Task 5).

## File Structure

| File | Isi |
|---|---|
| `lib/db.ts`, `lib/schema.sql` | koneksi, migrasi |
| `lib/crypto.ts`, `lib/auth.ts` | enkripsi key, sesi, token API |
| `lib/accounts.ts`, `lib/quota.ts` | akun platform, buku kuota |
| `lib/connectors/{types,google,cartesia,elevenlabs,index}.ts`, `lib/chunk.ts` | konektor |
| `lib/router.ts` | pemilihan dan failover |
| `lib/audio.ts`, `lib/generate.ts` | gabung audio, layanan generate, riwayat |
| `app/**` | halaman dan API |

---

### Task 1: Fondasi, database, enkripsi, login

**Files:** Create `package.json`, `tsconfig.json`, `vitest.config.ts`, `.env.example`, `.gitignore`, `lib/db.ts`, `lib/schema.sql`, `lib/crypto.ts`, `lib/auth.ts`, `tests/helpers.ts`, `tests/auth.test.ts`

**Interfaces — Produces:**
- `type Db = { query<R = any>(sql: string, params?: unknown[]): Promise<{ rows: R[] }> }`; `getDb(): Db`; `migrate(db: Db): Promise<void>`
- `testDb(): Promise<Db>` (PGlite yang sudah dimigrasi)
- `encryptSecret(plain: string, aad: string): string`; `decryptSecret(blob: string, aad: string): string` (AES-256-GCM)
- `register(db, email, password): Promise<string /*userId*/>`; `login(db, email, password): Promise<string | null /*sessionToken*/>`; `userFromSession(db, token): Promise<string | null>`; `createApiToken(db, userId): Promise<string>`; `userFromApiToken(db, token): Promise<string | null>`
- Tabel: `users`, `sessions`, `api_tokens` (token disimpan sebagai SHA-256), `platform_accounts` PK `(user_id, platform)`, `quota_usage` PK `(user_id, platform, bucket, period_start)` kolom `used bigint`, `profiles (id, user_id, name, lang, voices jsonb)`, `generations (id, user_id, platform, voice_id, units, skips jsonb, audio bytea, created_at)`

- [ ] **Step 1:** `git init`, salin folder `/home/user/docs` ke `docs/`, pasang dependensi.
- [ ] **Step 2:** Tulis tes:

```ts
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
```

- [ ] **Step 3:** `npx vitest run tests/auth.test.ts` → FAIL (modul belum ada).
- [ ] **Step 4:** Implementasi. Password minimal 8 karakter, email unik, sesi 30 hari.
- [ ] **Step 5:** Jalankan lagi → PASS. Commit `fondasi, database, login`.

### Task 2: Akun platform dan buku kuota

**Files:** Create `lib/accounts.ts`, `lib/quota.ts`, `tests/quota.test.ts`

**Interfaces — Produces:**
- `type Platform = 'google' | 'cartesia' | 'elevenlabs'` (di `lib/connectors/types.ts`)
- `saveAccount(db, userId, platform, a: { key?: string; limits: Record<string, number>; safety: number; resetDay: number /*1..28*/; commercial: boolean }): Promise<void>` (tanpa `key` = key lama dipertahankan; key baru mengembalikan status ke `ok`)
- `getAccount(db, userId, platform): Promise<(Account) | null>` dengan `Account = { key: string; limits; safety; resetDay; commercial; keyStatus: 'ok' | 'rejected' }`; `setKeyStatus(db, userId, platform, status)`
- `periodStart(now: Date, resetDay: number): string /*YYYY-MM-DD, UTC*/`
- `type QuotaKey = { userId: string; platform: Platform; bucket: string; periodStart: string }`
- `reserve(db, k, units, cap): Promise<boolean>`; `release(db, k, units)`; `exhaust(db, k, cap)`; `syncUsed(db, k, used)` (hanya menaikkan); `getUsed(db, k): Promise<number>`

- [ ] **Step 1:** Tulis tes:

```ts
expect(periodStart(new Date('2026-12-22T10:00:00Z'), 1)).toBe('2026-12-01');
expect(periodStart(new Date('2026-12-22T10:00:00Z'), 25)).toBe('2026-11-25');
expect(periodStart(new Date('2027-01-03T00:00:00Z'), 15)).toBe('2026-12-15');

const [a, b] = await Promise.all([reserve(db, k, 60, 100), reserve(db, k, 60, 100)]);
expect([a, b].filter(Boolean)).toHaveLength(1);
expect(await getUsed(db, k)).toBe(60);
expect(await reserve(db, k, 40, 100)).toBe(true);   // pas di batas
expect(await reserve(db, k, 1, 100)).toBe(false);
await release(db, k, 40);  await syncUsed(db, k, 10);
expect(await getUsed(db, k)).toBe(60);              // sync tidak menurunkan
await exhaust(db, k, 100);
expect(await getUsed(db, k)).toBe(100);
```

- [ ] **Step 2:** `npx vitest run tests/quota.test.ts` → FAIL.
- [ ] **Step 3:** Implementasi. `reserve` harus atomik: insert baris `used=0` bila belum ada, lalu satu `UPDATE ... SET used = used + $n WHERE ... AND used + $n <= $cap RETURNING used`. AAD enkripsi = `userId:platform`.
- [ ] **Step 4:** → PASS. Commit `akun platform dan kuota`.

### Task 3: Antarmuka konektor, pemotong naskah, Google

**Files:** Create `lib/connectors/types.ts`, `lib/connectors/google.ts`, `lib/chunk.ts`, `tests/chunk.test.ts`, `tests/google.test.ts`

**Interfaces — Produces:**

```ts
export type Lang = 'id' | 'en';
export type Voice = { id: string; name: string; lang: Lang; previewUrl?: string };
export type SynthInput = { text: string; voiceId: string; lang: Lang };
export class ProviderError extends Error { constructor(public kind: 'auth'|'quota'|'rate'|'voice'|'other', message: string) }
export interface Connector {
  platform: Platform;
  maxChunk: { size: number; measure: 'bytes' | 'chars' };
  defaultLimits: Record<string, number>;
  bucketFor(voiceId: string): string | null;
  cost(text: string): number;              // jumlah code point
  listVoices(key: string, lang: Lang): Promise<Voice[]>;
  synthesize(key: string, input: SynthInput): Promise<Buffer>;
  usage?(key: string): Promise<{ used?: number; remaining?: number }>;
}
```
- `chunkText(text: string, size: number, measure: 'bytes'|'chars'): string[]`
- `googleConnector(fetchFn = fetch): Connector`

Nilai Google (dari dokumen API `v1`): `GET https://texttospeech.googleapis.com/v1/voices?languageCode=id-ID|en-US`, `POST .../v1/text:synthesize` body `{input:{text}, voice:{languageCode, name}, audioConfig:{audioEncoding:'MP3'}}`, balasan `{audioContent: base64}`, header `X-Goog-Api-Key`. `languageCode` untuk synthesize diambil dari awalan nama suara. Potongan 4500 **byte**. Bucket dari nama `^[a-z]{2,3}-[A-Z]{2}-(Standard|Wavenet|Neural2|Chirp3-HD|Studio)-` → `standard|wavenet|neural2|chirp3|studio`, selain itu `null` (dan tidak muncul di `listVoices`). `defaultLimits`: standard 4000000, wavenet 4000000, neural2 1000000, chirp3 1000000, studio 1000000.

Pemetaan error (dipakai semua konektor): 401/403 → `auth`; 429 → `rate`, atau `quota` bila isi menyebut quota/limit habis; 404 atau pesan suara tidak ada → `voice`; lainnya → `other`. Pesan error tidak memuat key.

- [ ] **Step 1:** Tulis tes:

```ts
expect(chunkText('Halo dunia. Apa kabar?', 100, 'chars')).toEqual(['Halo dunia. Apa kabar?']);
expect(chunkText('Satu. Dua. Tiga.', 10, 'chars')).toEqual(['Satu. Dua.', 'Tiga.']);
const long = '😀'.repeat(3000);
const parts = chunkText(long, 4500, 'bytes');
expect(parts.join('')).toBe(long);
expect(parts.every(p => Buffer.byteLength(p) <= 4500)).toBe(true);

const g = googleConnector(fakeFetch);
expect(g.bucketFor('id-ID-Chirp3-HD-Kore')).toBe('chirp3');
expect(g.bucketFor('id-ID-Wavenet-A')).toBe('wavenet');
expect(g.bucketFor('Kore')).toBeNull();
expect((await g.synthesize('K', {text:'Halo', voiceId:'id-ID-Wavenet-A', lang:'id'})).toString()).toBe('mp3');
// dan: URL, header X-Goog-Api-Key, body; 403 -> kind 'auth'
```

- [ ] **Step 2:** `npx vitest run tests/chunk.test.ts tests/google.test.ts` → FAIL.
- [ ] **Step 3:** Implementasi. Potong di akhir kalimat, lalu spasi, lalu code point.
- [ ] **Step 4:** → PASS. Commit `konektor google`.

### Task 4: Konektor Cartesia dan ElevenLabs

**Files:** Create `lib/connectors/cartesia.ts`, `lib/connectors/elevenlabs.ts`, `lib/connectors/index.ts`, `tests/cartesia.test.ts`, `tests/elevenlabs.test.ts`

**Interfaces — Consumes:** Task 3. **Produces:** `cartesiaConnector(fetchFn?)`, `elevenLabsConnector(fetchFn?)`, `connectors(): Record<Platform, Connector>`

Cartesia (dari SDK resmi 6.3.1): base `https://api.cartesia.ai`, header `Authorization: Bearer <key>` dan `cartesia-version: 2026-08-14`.
- `GET /voices?limit=100[&starting_after=<id>]` → `{data:[{id,name,language}], has_more}`; saring `language === lang`.
- `POST /tts/bytes` body `{model_id:'sonic-3.5', transcript, voice:{id}, language: lang, output_format:{container:'mp3', sample_rate:44100, bit_rate:128000}}`.
- `GET /balance` → `{remaining_credits}` → `usage` mengembalikan `{remaining}`.
- bucket `default`, limit 20000, potongan 3000 chars. Asumsi 1 kredit = 1 karakter (belum diverifikasi).

ElevenLabs (dari SDK resmi 2.85.0): base `https://api.elevenlabs.io`, header `xi-api-key`.
- `GET /v2/voices?page_size=100[&next_page_token=]` → `{voices:[{voice_id,name,preview_url}], has_more, next_page_token}`; semua suara berlaku untuk `id` dan `en`.
- `POST /v1/text-to-speech/{voice_id}?output_format=mp3_44100_128` body `{text, model_id:'eleven_multilingual_v2'}`.
- `GET /v1/user/subscription` → `{character_count, character_limit}` → `usage` mengembalikan `{used: character_count}`.
- bucket `default`, limit 10000, potongan 4500 chars. Body error `detail.status === 'quota_exceeded'` → `quota` (walau status 401).

- [ ] **Step 1:** Untuk tiap konektor, tes dengan `fakeFetch`: URL, header, dan body persis seperti di atas; paginasi dua halaman menghasilkan gabungan; `usage`; untuk ElevenLabs `{status:401, body:{detail:{status:'quota_exceeded'}}}` → `kind 'quota'`.
- [ ] **Step 2:** → FAIL. **Step 3:** Implementasi. **Step 4:** → PASS. Commit `konektor cartesia dan elevenlabs`.

### Task 5: Router dan failover

**Files:** Create `lib/router.ts`, `tests/router.test.ts`, `tests/fakes.ts`

**Interfaces — Consumes:** Task 2, 3. **Produces:**

```ts
export type Candidate = { platform: Platform; voiceId: string };
export type Skip = { platform: Platform; reason: 'no_key'|'key_rejected'|'non_commercial'|'unsupported_voice'|'insufficient'|'failed'; short?: number };
export type RouteInput = { userId: string; text: string; lang: Lang; candidates: Candidate[]; commercial: boolean; now: Date };
export function preview(db, conns, input: RouteInput): Promise<{ chosen: Candidate | null; units: number; remaining?: number; skips: Skip[] }>; // tanpa memesan
export function route(db, conns, input: RouteInput): Promise<
  { ok: true; used: Candidate; units: number; chunks: Buffer[]; skips: Skip[] } |
  { ok: false; units: number; skips: Skip[] }>;
```

Aturan: `cap = floor(limit × safety)`; pesan seluruh `units` sebelum potongan pertama. Sebelum memesan, panggil `usage()` bila ada dan `syncUsed` (`used`, atau `limit - remaining`); kegagalan `usage` diabaikan. Bila potongan gagal: lepaskan potongan yang belum dikirim; potongan gagal tetap terhitung hanya untuk `kind 'other'`; `auth` → `setKeyStatus(rejected)`; `quota` → `exhaust`; lalu ulang seluruh naskah di kandidat berikutnya.

- [ ] **Step 1:** Tulis tes dengan konektor tiruan (`tests/fakes.ts`, bisa diatur gagal di potongan ke-n):

```ts
it('melewati yang kurang dan memakai pasangan berikutnya')   // skips[0] = {platform:'cartesia', reason:'insufficient', short: 1500-900}; used.platform 'google'
it('mode komersial melewati paket non-komersial')            // reason 'non_commercial'
it('gagal di potongan kedua mengulang seluruh naskah')       // semua chunk dari platform kedua; pemakaian platform pertama = panjang potongan 1+2
it('auth menandai key ditolak dan tidak menagih')            // used === 0, keyStatus 'rejected'
it('quota menghabiskan sisa')                                 // used === cap
it('suara yang sudah dihapus dilanjutkan ke pasangan')       // kind 'voice' -> reason 'failed', ok true
it('tidak ada yang cukup: tidak ada panggilan synthesize')   // ok false, semua used tetap 0
it('preview tidak memesan kuota')
```

- [ ] **Step 2:** → FAIL. **Step 3:** Implementasi. **Step 4:** → PASS. Commit `router dengan failover`.

### Task 6: Gabung audio

**Files:** Create `lib/audio.ts`, `tests/audio.test.ts`

**Interfaces — Produces:** `joinAndNormalize(chunks: Buffer[]): Promise<Buffer>` — ffmpeg (`execFile`, file sementara yang selalu dihapus), filter concat + `loudnorm=I=-16:TP=-1.5:LRA=11`, MP3 mono 44100 Hz 128k.

- [ ] **Step 1:** Tes: buat dua nada 1 detik dengan ffmpeg (`sine`), gabungkan; `ffprobe` durasi 1,9–2,2 detik, codec `mp3`. Input rusak → reject.
- [ ] **Step 2:** → FAIL. **Step 3:** Implementasi. **Step 4:** → PASS. Commit `gabung audio`.

### Task 7: Layanan generate dan riwayat

**Files:** Create `lib/generate.ts`, `tests/generate.test.ts`

**Interfaces — Consumes:** Task 5, 6. **Produces:**
- `runGeneration(db, deps: {conns; join: typeof joinAndNormalize; now?: () => Date}, userId, req: {profileId: string; text: string; commercial: boolean}): Promise<{ok:true; id: string; platform; units; skips} | {ok:false; error: 'invalid_text'|'no_profile'|'no_capacity'; units?; skips?}>`
- `listGenerations(db, userId)`, `getAudio(db, userId, id): Promise<Buffer | null>`, `purgeExpiredAudio(db, now)` (audio di-NULL-kan setelah 7 hari, baris riwayat tetap; dipanggil di awal tiap `runGeneration` dan `getAudio`)

- [ ] **Step 1:** Tes: teks `''`, `'   '`, dan 20.001 karakter → `invalid_text` tanpa panggilan konektor; profil milik pengguna lain → `no_profile`; `getAudio` pengguna lain → `null`; 8 hari kemudian audio `null` tetapi masih ada di riwayat; sukses menyimpan platform, units, dan skips.
- [ ] **Step 2:** → FAIL. **Step 3:** Implementasi. **Step 4:** → PASS. Commit `layanan generate`.

### Task 8: Web

**Files:** Create `app/layout.tsx`, `app/login/page.tsx`, `app/platforms/page.tsx`, `app/profiles/page.tsx`, `app/page.tsx` (Generate), `app/history/page.tsx`, `app/api/{auth,platforms,voices,sample,profiles,preview,generate,audio/[id]}/route.ts`, `lib/session.ts`, `tests/e2e.test.ts`

**Interfaces — Consumes:** Task 1–7. **Produces:** `requireUser(req): Promise<string>` (cookie `httpOnly`, `sameSite=lax`, `secure` di produksi); route POST/PUT/DELETE menolak `Origin` asing.

Isi halaman:
- Platform: per platform isi key, batas per bucket (terisi `defaultLimits`), tanggal reset, centang "Paket ini boleh komersial" (bawaan: Google ya, Cartesia dan ElevenLabs tidak), sisa kuota, panduan singkat mendapatkan key, peringatan "pemakaian di luar aplikasi ini tidak terhitung"; untuk Google anjurkan peringatan anggaran.
- Profil: nama, bahasa, baris berurutan (platform + suara, bisa naik/turun), tombol contoh. Contoh ElevenLabs memakai `previewUrl`; lainnya `/api/sample` yang lewat `route` (terhitung kuota) dengan kalimat tetap pendek.
- Generate: sesuai sketsa spec; "N karakter → akan pakai: X (sisa Y)" dari `/api/preview`; setelah selesai tampilkan platform dan alasan tiap skip, atau kekurangan per platform.
- Riwayat: daftar, putar, unduh.

- [ ] **Step 1:** Tes e2e Playwright (Chromium terpasang) terhadap `next start` dengan PGlite dan konektor tiruan lewat env `FAKE_PROVIDERS=1` (ditolak bila `NODE_ENV=production` tanpa `E2E=1`): daftar → simpan key → buat profil → generate → pemutar audio muncul; respons `/api/platforms` tidak memuat string key.
- [ ] **Step 2:** → FAIL. **Step 3:** Implementasi. **Step 4:** → PASS, lalu ambil screenshot tiap halaman untuk pemilik. Commit `antarmuka web`.

### Task 9: API gaya OpenAI dan panduan

**Files:** Create `app/api/v1/audio/speech/route.ts`, `app/api/tokens/route.ts`, `README.md`, `tests/openai-api.test.ts`

**Interfaces — Consumes:** `userFromApiToken`, `runGeneration`.

`POST /v1/audio/speech` (rewrite ke route di atas), `Authorization: Bearer <token>`, body `{input: string, voice: <nama atau id profil>, commercial?: boolean}` (`model` diabaikan) → `audio/mpeg` dengan header `X-VO-Platform`. Error `{error:{message,code}}`: 401 token salah, 400 `invalid_text`, 404 `no_profile`, 429 `no_capacity`. Tombol buat token ada di halaman Platform.

- [ ] **Step 1:** Tes untuk kelima status di atas. **Step 2:** → FAIL. **Step 3:** Implementasi.
- [ ] **Step 4:** README: env, menjalankan, kebutuhan ffmpeg di server, cara mendapat key tiap platform, dan daftar yang belum diuji dengan key asli.
- [ ] **Step 5:** `npx vitest run && npx tsc --noEmit && npm run build` → semua lulus. Commit `api openai dan panduan`.

---

## Setelah tahap 1 (butuh pemilik)

- Uji tiap konektor sekali dengan key asli, cek angka kuota di halaman resmi. Container ini memblokir `api.cartesia.ai` dan `api.elevenlabs.io`.
- Paket gratis ElevenLabs bisa menolak permintaan dari IP server atau suara library lewat API (belum diverifikasi); uji sebelum diandalkan.
