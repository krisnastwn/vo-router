# Design: PULSE Studio and local Shorts rendering

Status: approach approved ("render on my own PC"). Date: 2026-12-23.

## Intent

Bring the workflow of the app shown in the "Sistem Retention Trap" tutorial (script, voice-over,
source video, render) into VO Router, with the script built on the PULSE framework.

## PULSE (for 30-60 second Shorts)

| Segment | Seconds | Job |
|---|---|---|
| Provoke | 0-2 | Open a gap: clear result, concrete scale, one withheld element |
| Uncertainty | 3-8 | Add a second question; break a common assumption |
| Lock | 8-35 | A small surprise every 5-7 seconds |
| Satisfy | 35-52 | Pay the promise, plus an unexpected twist |
| Echo | 52-60 | Open or closed ending; never a like/subscribe request |

Prompts are written in our own words; the book's text is not copied into the repository.

## Stages

1. **PULSE Studio (web).** Topic, niche, audience, tone, language, length. 10 hook variations,
   a script split into PULSE segments, live checks while editing, then send to voice-over.
2. **Local renderer (runs on the user's PC).** Takes the script, the voice-over and the user's
   own clips; cuts on every beat; 9:16 with blurred background and captions.
3. **As in the video.** YouTube search and download, automatic clip matching.

Each stage gets its own plan. Only stage 1 is planned now.

## Approaches

| Approach | For | Against |
|---|---|---|
| **A. Web for script and voice, companion program on the PC for rendering** | Handles large AI models, as in the video | Must be installed |
| B. Render on the web server | Usable from a phone | Free hosting is too small; downloads from servers are often blocked |

Chosen: **A**.

## Stage 1 decisions

- Script writer is Gemini (`gemini-flash-latest`, override with `GEMINI_MODEL`), with each user's own key,
  stored encrypted like the other keys. It is separate from the TTS platforms and their quotas.
- A script is `{ provoke, uncertainty, lock: string[], satisfy, echo }`; each `lock` entry is one beat.
- Durations are estimates at 2.5 words per second. Checks warn and never block.
- UI text stays in English; scripts can be Indonesian (default) or English.

## Non-goals of stage 1

Video handling, reference-video analysis, content calendar, performance analysis, saved script history.

## Risk for stage 3

Reusing other people's footage can draw copyright claims and block monetisation.

## Stage 2 decisions (builder's calls)

- `renderer/` is a Node program with no dependencies, using the PC's ffmpeg. Input is one folder:
  one audio file, `script.txt` (one beat per line, downloaded from PULSE Studio) and video or image
  clips, in the folder or in `clips/`. Output is `output.mp4` in that folder. The PC is a Mac:
  `render.command` is double-clicked and the folder dragged into its window. Captions need libass,
  which on Homebrew is in `ffmpeg-full`, not `ffmpeg`.
- Beat times are shared out by text length, then moved to a pause in the voice within 0.8 s.
- A new shot starts on every beat; beats over 6 s are split. Clips are used in name order, in turn,
  each continuing where it left off. Clip sound is dropped.
- 1080x1920, 30 fps: a 3:4 centre crop over a blurred fill, captions of up to 3 words with the
  spoken word highlighted. Word times are estimates (no speech recognition).

## Stage 3 decisions (builder's calls)

- `renderer/sources.command` searches YouTube (words from the user, or suggested by Gemini from
  `script.txt`), lists 5 results, and downloads up to 3 picks (or pasted YouTube links) into `clips/`,
  video only, 1080p at most. Uses `yt-dlp` from Homebrew.
- Matching uses Gemini instead of a local CLIP model: scene changes are found with ffmpeg, one small
  frame per scene (60 at most) is sent with the script lines, and Gemini picks one per shot.
- The key is read from `GEMINI_API_KEY` or `~/.pulse-gemini-key` (asked once, mode 600).
  Without a key, or if Gemini fails, clips are used in name order as in stage 2.
