# Sources and matching (stage 3) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans.

**Goal:** Fetch source videos from YouTube and match their scenes to the script.
**Spec:** docs/superpowers/specs/2026-12-23-pulse-studio-design.md

## Global Constraints
No npm dependencies in `renderer/`. Tests reach neither YouTube nor Gemini.

## Review Focus
- Gemini returns repeated, missing or out-of-range choices: every shot still gets a scene.
- No key or a failing Gemini: the render still finishes.
- A pasted link that is not YouTube, or starts with "-", never reaches yt-dlp.
- Video titles cannot send control codes to the terminal.
- A clip without scene changes still offers several start times.

## Task 1: `renderer/gemini.mjs`, `renderer/match.mjs`, matching in `render.mjs`
## Task 2: `renderer/sources.mjs`, `renderer/sources.command`, README
