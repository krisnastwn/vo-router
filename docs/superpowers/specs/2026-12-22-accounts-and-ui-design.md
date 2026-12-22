# Design: several accounts per platform, and a clearer UI

Status: approved. Date: 2026-12-22.

## Why
The user has more than one Cartesia and ElevenLabs account, and wants a UI that is easier to use with colours that sit well together.

## Goals
- Several named accounts per platform for Cartesia and ElevenLabs, used in the order the user sets. Google keeps one.
- Quota is tracked per account. One voice-over uses one account.
- When an account is short or fails, the next account is tried before the next platform.
- Existing keys and usage records survive the upgrade.
- UI: side navigation (top bar on phones), neutral slate base with one indigo accent; green, amber and red only for status. Light and dark.
- Home shows remaining quota above the generate form. Guides and advanced settings are folded away.

## Non-goals
New libraries, changes to voice profiles, automatic account sign-up.

## Approaches
- **Accounts under each platform (chosen):** profiles stay one voice per platform; the router walks accounts.
- Accounts as separate profile rows: more control, but every profile has to be edited for each new account.

## Risk accepted
Several free accounts used to multiply free quota may break a platform's terms. The user was told and chose to continue.
