# VO Router

Generate Indonesian and English voice-overs with your own API keys for Google Cloud TTS, Cartesia and ElevenLabs.
The quota is checked before generating; when one platform does not have enough, the app switches automatically to the paired voice on the next one.

The **Voice samples** page plays one short sentence per model, which counts against the quota. A light/dark theme switch is in the menu.

You can add several Cartesia and ElevenLabs accounts; they are used in the order you set, each with its own quota. Check each platform's terms before using several free accounts.

## Running

Requires Node 22, Postgres (Supabase works) and **ffmpeg** on the server.

```bash
cp .env.example .env.local   # set DATABASE_URL and ENCRYPTION_KEY (openssl rand -base64 32)
npm install
npm run build
npm start
```

Tables are created automatically on first use.

- Never change or lose `ENCRYPTION_KEY`: stored API keys cannot be opened without it.
- In production the login cookie is only sent over HTTPS (or `localhost`).
- Anyone who can reach the app can sign up, unless `ALLOW_REGISTRATION=false`.

## Deploying (Render + Neon)

1. Create a project on neon.com and copy its connection string (`...?sslmode=require`).
2. Generate a key once and keep it safe: `openssl rand -base64 32`.
3. On Render: **New → Web Service**, pick this repository, Language **Docker**, Free plan.
4. Set the environment variables `DATABASE_URL` and `ENCRYPTION_KEY`, then deploy.
5. Open the URL, create your account, then add `ALLOW_REGISTRATION=false` to close sign-up.

It also runs on a VPS:

```bash
docker build -t vo-router .
docker run -p 3000:3000 --env-file .env.local vo-router
```

Login only works over HTTPS (or `localhost`), so put an HTTPS reverse proxy in front on a VPS.

## Getting API keys

| Platform | Steps | Commercial use (free plan) |
|---|---|---|
| Google | Cloud Console: enable billing and the Cloud Text-to-Speech API, create a restricted API key, set a budget alert | check Google's terms |
| Cartesia | play.cartesia.ai, API Keys menu | no |
| ElevenLabs | elevenlabs.io, API key with Text to Speech, Voices and User (read) permissions | no |

## PULSE Studio

The **PULSE Studio** page writes scripts for 30–60 second Shorts in five segments: Provoke, Uncertainty,
Lock, Satisfy and Echo. It suggests 10 hooks, checks the script while you edit it (timings are estimates
at 2.5 words per second) and sends it to voice-over.

It needs your own Gemini API key from [Google AI Studio](https://aistudio.google.com/apikey); the key is
stored encrypted. Check Google's limits for your plan. The model is `gemini-flash-latest`; set
`GEMINI_MODEL` to use another. Check facts before publishing: the writer can be wrong.

## Making the video (on your Mac)

`renderer/` turns one folder into `output.mp4`: 1080x1920, a new shot on every line of the script,
captions that highlight the spoken word, and your voice-over.

Install once ([Homebrew](https://brew.sh) first):

```bash
brew install node ffmpeg-full
```

On an Intel Mac, Homebrew may build `ffmpeg-full` from source for hours. Skip it and run this instead,
which downloads a ready-made ffmpeg into `~/.pulse/bin`:

```bash
bash renderer/setup-intel-mac.sh
```

Put these in one folder:

- the voice-over (`vo.mp3` from the Generate page),
- `script.txt` (**Download script.txt** on PULSE Studio; one line per beat),
- your videos or images, in the folder or in a `clips` folder inside it (used in name order).

Then double-click `renderer/render.command`, drag the folder into the window and press Enter.
If macOS blocks it the first time, allow it under System Settings → Privacy & Security.

### Source videos from YouTube

```bash
brew install yt-dlp
```

On an Intel Mac, Homebrew may build this from source, which takes very long. Stop it with Ctrl+C and
download the ready-made program instead (it uses the Node you already have):

```bash
curl -L https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp_macos -o /usr/local/bin/yt-dlp && chmod +x /usr/local/bin/yt-dlp
```

Double-click `renderer/sources.command`, drag your project folder in, then type search words or paste a
link (Enter alone suggests words from `script.txt`). Pick up to 3 videos; they are saved in `clips/`.

With a Gemini API key, `render.command` looks for scene changes and lets Gemini choose a scene for each
shot; small frames from your clips are sent to Google for this. It asks for the key once and keeps it in
`~/.pulse-gemini-key` (delete that file to remove it). Without a key, clips are used in name order.

Videos from YouTube belong to their owners. Reusing them can draw copyright claims and cost you
monetisation, and downloading is against YouTube's terms unless you have permission.

Cut and caption times are estimated from the text and the pauses in the voice, so check the result.
Clip sound is not kept. Use footage you have the right to use.

## API

```bash
curl http://localhost:3000/v1/audio/speech \
  -H "Authorization: Bearer $VO_TOKEN" \
  -d '{"voice":"Narrator","input":"Hello world"}' -o vo.mp3
```

The optional `expression` field is `normal` (default), `cheerful`, `calm`, `energetic` or `sad`; the MCP tool accepts it too. The effect differs per platform.
The optional `platform` field (`google`, `cartesia` or `elevenlabs`) uses that platform only; leave it out to switch automatically.
The optional `commercial` field must be a boolean (`true`/`false`); it defaults to `false`.

## MCP (Claude Code and other MCP clients)

`mcp/server.mjs` lets an AI assistant on your computer list your voice profiles and save voice-overs as MP3 files. It needs no extra packages. The app must be running, and you need a token from **Platforms → API token**.

```bash
claude mcp add --scope user -e VO_TOKEN=your-token -- vo-router node "$(pwd)/mcp/server.mjs"
```

For other MCP clients that read a JSON configuration:

```json
{ "mcpServers": { "vo-router": { "command": "node", "args": ["/path/to/vo-router/mcp/server.mjs"], "env": { "VO_TOKEN": "your-token" } } } }
```

Optional settings: `VO_URL` (default `http://localhost:3000`, must be `https` for another machine) and `VO_OUTPUT_DIR` (default `~/Downloads`).

## Other platforms

On the **Platforms** page you can add any service with OpenAI's speech API (`POST {base URL}/audio/speech`): give it a name, base URL, model and voice names, then save a key. It is then used like the built-in platforms, as `custom-<name>` in the API.

Addresses must be `https` and public. To use a server on your own computer or network (such as a local Kokoro), set `ALLOW_PRIVATE_PROVIDERS=true`. Do this only on an installation that only you can sign up to, because it lets users make the app call internal addresses.

## Quota notes

- Quota is tracked per user. Two users (or two accounts) sharing one Google project are counted separately, so together they can exceed the free quota. Use one key per project and set a budget alert.
- Google quota follows the calendar month in Pacific time.
- Google Standard and WaveNet voices share one quota here, because Google bills them under the same SKU. The **Details** button shows the usage of each model.

## Tests

```bash
npm test                              # calls no real platform
npm run build && E2E=1 npx vitest run # includes the browser test (needs Playwright installed)
```

## Not yet tested with real keys

- All three connectors have only been tested against fake responses.
- The default quota numbers (Cartesia 20,000, ElevenLabs 10,000, Google per voice type) must be checked against each official page.
- 1 Cartesia credit = 1 character is an assumption.
- ElevenLabs' free plan may reject requests from server IPs, or library voices over the API.
