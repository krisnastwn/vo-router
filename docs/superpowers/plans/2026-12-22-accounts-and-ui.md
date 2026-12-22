# Accounts and UI Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans.

**Goal:** Several accounts per platform, then a clearer UI.
**Architecture:** An account is `(user, platform, slot)`; slot 1 is the existing key. `lib/router.ts` walks a platform's accounts by `position`.
**Tech Stack:** unchanged.
**Spec:** `docs/superpowers/specs/2026-12-22-accounts-and-ui-design.md`

## Global Constraints
No new dependencies. English UI. Tests call no real platform. Keys never reach the browser. Migration is idempotent and keeps data.

## Review Focus
1. Upgrading a database that already has a key and usage: both survive, migration can run twice.
2. The same key added twice is refused (it would double-count quota).
3. A deleted extra account's usage is not inherited by a newly added one.
4. A voice that exists only in one account falls through to the next.
5. Two skips on the same platform are shown separately, with account names.

## Tasks
### Task 1: accounts, quota, router (`tests/accounts.test.ts` first)
Files: `lib/schema.sql`, `lib/{accounts,quota,router,generate}.ts`.
Produces: `saveAccount(db,user,platform,{slot?: number|'new', label?, key?, ...settings}): Promise<number>`, `listAccounts(db,user,platform)`, `moveAccount(db,user,platform,slot,-1|1)`, `getAccount/setKeyStatus/deleteAccount` take `slot = 1`; `Skip.account?` and route result `account?` are set only when the platform has more than one account.
- [ ] Failing tests, implement, all tests pass, commit.
### Task 2: API routes and UI
Files: `app/api/{platforms,voices,history}/route.ts`, `app/**`, `tests/e2e.test.ts`.
Produces: `GET /api/platforms` → `{platforms:[{platform, multi, hasKey, defaults, accounts:[...]}]}`; `PUT {platform, slot, label, ...}`; `PATCH {platform, slot, move}`; `DELETE ?platform&slot`.
- [ ] Extend the browser test (add a second account), implement, check screenshots in light, dark and phone width, commit.
