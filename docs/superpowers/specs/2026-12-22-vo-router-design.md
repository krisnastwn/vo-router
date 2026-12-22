# Design: VO Router (one door to free text-to-speech)

Status: approved. Date: 2026-12-22.

## Goal

Make Indonesian and English voice-overs without paying for a subscription, using the free
quotas of several platforms. The system works out what is needed before generating, and
switches platform automatically when the quota is too low. Used by the owner and others.

## Objectives

- Before generating, the user sees the character count, the platform that will be used and the remaining quota.
- Platform switching is automatic, but only to the paired voice the user chose.
- One voice-over always uses one platform and one voice.
- Users are never billed without knowing it.

## Non-goals (first version)

- Voice cloning, SSML editor, payments or selling plans.
- Identical voices across platforms (not achievable).
- Several accounts per platform to multiply free quota. One key per platform per user.

## It has failed if

- The system goes past a free quota and causes a bill.
- A voice-over marked "commercial" is made on a non-commercial plan.
- The voice changes in the middle of a voice-over.

## Approaches considered

| Approach | For | Against |
|---|---|---|
| A. Everyone shares the owner's keys | Easiest for users | Quota runs out fast, billing and abuse risk falls on the owner, may break free-plan terms |
| **B. Each user brings their own keys** | Capacity grows with users, low cost for the owner | Users must sign up to each platform |
| C. Hybrid | Easy to try | Most to build, keeps the risks of A |

Chosen: **B**.

## Use

1. Sign up and sign in.
2. **Platforms** page: enter API keys, read a short guide for getting them, set the quota limit, reset day and plan type (free non-commercial, or commercial allowed).
3. **Voice profiles** page: name it (e.g. "Female narrator"), pick a language, then one voice per platform after hearing samples. Row order is priority order.
4. **Generate** page:

```
Profile: [Female narrator v]     [ ] For commercial use
Script: [..........................................]
2,350 characters  →  will use: Google (remaining 940,000)
[Generate]  →  play / download MP3
```

5. **History** page: results, platform used, characters used, and why any platform was skipped.

## Routing rules

For each platform in the profile, in order, skip it when:

- the key is missing or rejected,
- "For commercial use" is ticked but the plan is non-commercial,
- the remaining quota is smaller than the whole script needs.

The first platform that passes is used without asking. The result names the platform used and
why it switched. If none has enough, nothing is generated and the shortfall is shown per
platform. A script is never split across platforms.

If a platform fails midway, the whole voice-over is redone on the next one.
Characters already sent are still counted as used.

## Quota counting

- Tracked by the app per user, per platform, per period.
- When a platform reports usage, that figure is used to correct the record.
- Default safety limit is 90% of the quota the user entered.
- Quota is reserved before generating, so two concurrent requests cannot use the same remainder.
- Each connector counts characters or credits the way its platform does.
- One-off credit (Deepgram) does not reset.

The local record does not know about usage outside this app. Users are told so, and for
platforms that can bill (Google) are advised to set a budget alert.

## Connectors and phases

| Phase | Platforms | Languages |
|---|---|---|
| 1 | Google Cloud TTS, Cartesia, ElevenLabs | ID, EN |
| 2 | Azure (ID, EN), Deepgram (EN only) | |
| 3 | Gemini, Fish Audio (Indonesian support unconfirmed) | |

Default quota numbers must be checked against official pages. So far only Google's pricing
has been checked on its official page.

Every connector offers the same abilities: list voices, count cost, generate, and (where
available) read usage. Adding a platform means adding one connector.

## Technical

- Web app with Next.js and Postgres/Supabase. Hosting is open.
- User API keys are stored encrypted, used only on the server, never sent back to the browser and never logged.
- Long scripts are split to each platform's per-request limit (on the same platform), then joined.
- MP3 output with normalized loudness.
- Results are kept for 7 days.
- OpenAI-style API (`/v1/audio/speech`) with a per-user token, using the same routing rules.

## Verification

- Routing and quota rules are tested with fake connectors, including concurrent requests and mid-way failures.
- Each connector is tested once with a real key.
