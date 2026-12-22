# VO Router Phase 1 Implementation Plan

This is the plan phase 1 was built from. Changes made after code review are listed at the end.

**Goal:** A web app that generates Indonesian/English voice-overs with the user's own Google, Cartesia and ElevenLabs keys, counts quota, and switches platform automatically.

**Architecture:** One Next.js app. Logic (quota, routing, connectors, audio) lives in `lib/` with no dependency on Next, and takes `Db` and connectors as parameters so it can be tested with PGlite and fakes. Routes and pages are thin.

**Tech stack:** Node 22, Next.js 16 (App Router), strict TypeScript, Postgres via `pg`, PGlite and `vitest` for tests, system ffmpeg.

**Spec:** `docs/superpowers/specs/2026-12-22-vo-router-design.md`

## Global constraints

- Languages: `id` and `en` only.
- One voice-over = one platform and one voice.
- Default safety limit `0.9`.
- One key per platform per user. Keys are encrypted, never sent to the browser, never logged.
- Results kept 7 days, MP3 output, 20,000 characters maximum per request.
- Tests never call a real platform (`fetch` is injected).
- Environment: `DATABASE_URL`, `ENCRYPTION_KEY` (32 bytes, base64).

## Decisions beyond the spec

- Own email + password login (scrypt) and audio stored in Postgres, so any Postgres works.
- Google quota is tracked per voice type (Standard, WaveNet, Neural2, Chirp3-HD, Studio). Other voices are refused because they have no free quota.
- Azure, Deepgram, Gemini and Fish Audio get separate plans.

## Review focus

1. Empty, whitespace-only or over-long scripts are rejected without touching quota.
2. Long scripts without spaces, or with emoji, split under the limit without corrupting characters.
3. Concurrent requests near the cap: only what fits runs.
4. A reset day later than today means the period began last month.
5. A voice deleted on the platform falls through to the next one.

## Tasks

Each task was done test-first and committed separately.

| # | Task | Main files | Proven by |
|---|---|---|---|
| 1 | Database, encryption, login | `lib/db.ts`, `lib/schema.sql`, `lib/crypto.ts`, `lib/auth.ts` | `tests/auth.test.ts` |
| 2 | Platform accounts and quota ledger (atomic reserve) | `lib/accounts.ts`, `lib/quota.ts` | `tests/quota.test.ts` |
| 3 | Connector interface, text splitting, Google | `lib/connectors/{types,google,http}.ts`, `lib/chunk.ts` | `tests/{chunk,google}.test.ts` |
| 4 | Cartesia and ElevenLabs | `lib/connectors/{cartesia,elevenlabs,index}.ts` | `tests/{cartesia,elevenlabs}.test.ts` |
| 5 | Router and failover | `lib/router.ts` | `tests/router.test.ts` |
| 6 | Audio joining and loudness | `lib/audio.ts` | `tests/audio.test.ts` |
| 7 | Generation service, profiles, history | `lib/generate.ts`, `lib/profiles.ts` | `tests/generate.test.ts` |
| 8 | Web pages and routes | `app/**`, `lib/{server,session}.ts` | `tests/e2e.test.ts` |
| 9 | OpenAI-style API and README | `app/api/v1/audio/speech`, `app/api/tokens` | `tests/openai-api.test.ts` |

## Key interfaces

- `Connector`: `bucketFor`, `cost`, `listVoices`, `synthesize`, optional `usage`; failures are `ProviderError` with kind `auth | quota | rate | voice | other`.
- Reservation: `cap = floor(limit × safety)`; the whole script is reserved before the first chunk. On failure, unsent chunks are released; the failed chunk counts only for `other`.
- `auth` marks the key rejected; `quota` uses up the period.

## Changes after code review

- Google quota follows the Pacific calendar month; changing a reset day keeps usage.
- A broken response becomes a `ProviderError`, so failover still happens.
- `commercial` must be a boolean; Google 429 is treated as a rate limit.
- Login rate limiting, sign-out, key deletion, readable errors, row level security.

## After phase 1

- Test each connector once with a real key and check the quota numbers on official pages.
- Check whether ElevenLabs' free plan accepts requests from a server IP.
