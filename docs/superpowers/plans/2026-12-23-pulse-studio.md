# PULSE Studio (stage 1) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans.

**Goal:** Write PULSE-structured Shorts scripts in the web app and send them to voice-over.
**Architecture:** Pure rules in `lib/pulse.ts` (shared with the browser), a Gemini client in `lib/writer.ts`, two API routes, one page.
**Spec:** docs/superpowers/specs/2026-12-23-pulse-studio-design.md

## Global Constraints
No new dependencies. API keys encrypted, never returned to the browser. Tests call no real service.

## Review Focus
- Gemini returns something that is not the expected JSON -> readable error, no crash.
- Missing or rejected Gemini key -> tells the user where to add it.
- User edits a segment to empty -> check fails, script text has no blank gaps.
- Huge topic or unknown option values -> rejected with 400.
- Error text from Gemini must not contain the key.

## Task 1: Rules (`lib/pulse.ts`, `tests/pulse.test.ts`)
`Script`, `seconds(text)`, `fullText(script)`, `parseScript(value): Script`, `checkScript(script): Check[]` where `Check = { id, ok, label }`.
Test first, implement, commit.

## Task 2: Writer and key (`lib/writer.ts`, `schema.sql`, `tests/writer.test.ts`)
`parseBrief(value): Brief`, `writeScript(writer, brief, hook?)`, `writeHooks(writer, brief)`, `geminiWriter(key, fetchFn)`, `saveWriterKey/getWriterKey/deleteWriterKey(db, userId)`.
Test first, implement, commit.

## Task 3: Routes and page (`app/api/writer-key`, `app/api/script`, `app/script/page.tsx`, nav, Generate page prefill, e2e, README)
Extend the browser test first; then implement; run unit, typecheck, build and browser tests; commit.
