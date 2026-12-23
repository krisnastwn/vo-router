# PULSE Renderer (stage 2) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans.

**Goal:** Turn a folder of voice, script and clips into a captioned 9:16 video on the user's PC.
**Spec:** docs/superpowers/specs/2026-12-23-pulse-studio-design.md

## Global Constraints
No npm dependencies in `renderer/`. Runs on macOS; paths with spaces work. Tests use generated media only.

## Review Focus
- Folder with spaces or non-ASCII names renders.
- Clip shorter than its shot is looped; portrait, landscape and odd sizes all fill the frame.
- A second run does not use the earlier output.mp4 as a clip.
- Caption text with braces or backslashes cannot break the subtitle file.
- Missing audio, script or clips gives a plain message.

## Task 1: Planning rules (`renderer/plan.mjs`, `tests/renderer.test.ts`)
`beatTimes(lines, duration, pauses)`, `shots(times, max)`, `captions(lines, times)`, `toAss(captions)`.

## Task 2: Render command (`renderer/render.mjs`, `renderer/render.command`)
`render(folder): Promise<string>`; integration test with real ffmpeg.

## Task 3: Download button on PULSE Studio, README, browser test
