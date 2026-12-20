# Clip to Hevy

Clip to Hevy takes a TikTok workout video that someone shares or pastes as a link, reads the video's caption, on-screen text and, when TikTok has them, its subtitles, and puts the exercise, or the whole workout of up to 20 exercises, with their technique cues into a Hevy routine. The cues are saved as pinned notes on the exercise. The app is live at https://clip-to-hevy.vercel.app. It is an entry for Hevy Labs (Hevy's developer competition) in the Utility category.

## How it works

1. Share a TikTok video to the app from the iPhone share menu (see "iPhone share menu"), or paste the link on the home page. Connect your Hevy account first if you have not; after connecting you return to the same link.
2. The app shows a preview: the exercise it found, or a list with one row per exercise when the video is a whole workout (up to 20), the technique cues the video gave, and the sets and reps. When the video does not state sets and reps, the preview defaults to 2 sets of 6 reps and says "not from the video"; when it gives a rep range (such as 8-12), the reps are left blank and the range is kept.
3. Each exercise is matched to your Hevy exercise list. You can change the match by searching, or create a custom exercise in Hevy (type, equipment and muscle group are pre-filled as a guess and editable).
4. Choose a destination: a new routine, or an existing routine. Adding to an existing routine reads the routine and writes it back with the new exercises at the end.
5. Edit the cues if you want, then tap Save. Nothing is written to Hevy before that (or before you tap Create custom exercise). When the exercise came from a link, it ends with a note naming the creator and the video link; text you pasted has no such note.
6. If the video has no cues, "Suggest cues" can fill in general technique cues for that exercise. They are labelled as suggested by the app, not from the video, and are saved with "Suggested:" in front.
7. If the link cannot be read (private video, photo slideshow, a block by TikTok, a non-TikTok link), you can paste the workout text instead and it goes through the same flow.

## How the data flows

- **TikTok.** The server fetches the TikTok page for the link you gave and reads the caption, the on-screen text stickers and the creator's handle from the page data (`src/lib/tiktok.ts`). When the page lists TikTok's own subtitles, auto-generated ones first, it also fetches that one small text file (https, only TikTok's subtitle hosts, no redirects, at most 200 KB and 5 seconds, at most 6,000 characters kept) and sends its text to the model as speech; video and audio are never downloaded, and if the file cannot be read the clip loads without it (`src/lib/subtitles.ts`). The page is fetched only from `tiktok.com` and its subdomains, and the subtitle text file only from TikTok's own subtitle hosts (`tiktokcdn.com`, `tiktokcdn-us.com`, `tiktokcdn-eu.com` and their subdomains); the page address is checked before the request, at every redirect and on the final URL; the subtitle address is checked before the request, and a redirect there is refused (`isAllowedUrl` in `src/lib/tiktok-url.ts`, `fetchClipSource` in `src/lib/tiktok.ts`). Only https links are fetched, with no port; a redirect to plain http on a TikTok host is upgraded to https, any other is refused. The request times out after 8 seconds, follows at most 5 redirects and reads at most 2 MB of the page. A link to Instagram is not fetched at all: it gets its own message asking for the caption to be pasted instead.
- **Claude API.** The caption, on-screen text and subtitles (or the text you pasted) are sent to Anthropic's `claude-haiku-5-5` model, at most 5,000 characters of caption and on-screen text plus 6,000 of subtitles per clip, which returns the exercises, cues and sets/reps and also a guess of exercise type, equipment and muscle group for use if you create the exercise (`src/lib/extract.ts`, `src/app/api/clip/route.ts`). The video text is wrapped in tags and the prompt tells the model to treat it as data. Matching to your Hevy exercise list runs in the app, not in the model (`src/lib/match.ts`). Only if you tap Suggest cues, the name of that exercise alone is sent (`src/lib/extract.ts` `suggestCues`, `src/app/api/suggest-cues/route.ts`); the name shown is the Hevy exercise you matched, so it can be the name of one of your own Hevy exercises (`src/app/add/ExerciseCard.tsx`). Nothing else from your Hevy account is sent to the model.
- **Hevy.** The Hevy OAuth app is registered with the scopes `modify-routine` and `modify-exercise` only. The code sends no scope parameter: the authorize URL carries only the client id, redirect URI and state (`src/lib/hevy/oauth.ts`), so the scopes are the ones set on the Hevy OAuth app. No workout endpoint is called anywhere in `src`. The calls, all to `https://api.hevyapp.com` with the user's token (`src/lib/hevy/client.ts`):
  - `GET /v1/exercise_templates` (all pages)
  - `GET /v1/routines` (all pages), `GET /v1/routines/{id}`
  - `POST /v1/routines` (new routine), `PUT /v1/routines/{id}` (add to routine)
  - `POST /v1/exercise_templates` (create custom exercise)
  - Token exchange and refresh go to `https://hevy.com/api/token` (`src/lib/hevy/oauth.ts`).
- Writes to Hevy happen only in `POST /api/save` and `POST /api/custom-exercise` (`src/app/api/save/route.ts`, `src/app/api/custom-exercise/route.ts`).
- `src/app/privacy/page.tsx` is the in-app privacy page. It covers what is read, what goes to the AI model, what is stored, what is asked of Hevy and how to disconnect.

## What is not stored

- The app keeps no copy of your clips or Hevy data. The Hevy connection (access and refresh tokens, Hevy user id and username) lives in an encrypted, http-only, secure cookie in your browser, set with iron-session (a library that keeps the session in an encrypted cookie) and lasting up to 365 days after your last visit (`src/lib/session.ts`). During connection a third, short-lived sign-in cookie holds the sign-in state value and the page to return to (`src/app/api/oauth/start/route.ts`). Disconnect removes the Hevy connection and any sign-in in progress, and keeps the daily count (`src/app/api/disconnect/route.ts`). To enforce the daily limits, the server keeps two numbers per connected account, the count of today’s clips and cue suggestions and the count of today’s requests to Hevy, under a scrambled ID (an HMAC of the Hevy user id), and one number for the whole app, in Upstash Redis, the app’s data store. Each is set to expire two days after its last change, so it is deleted within three days.
- Video files are never downloaded. Only the page's text data and, when listed, one subtitle text file are read (`src/lib/tiktok.ts`).
- Logging: the only logging in `src` is one `console.error` line when Hevy answers a request with HTTP 400, and a `[limits] store unavailable: <reason>` warning (reason only: `timeout`, `network`, `http-<status>`, `bad-answer`, `bad-url`, `no-user-id` or `half-configured`; at most once per reason per hour, never a URL, token, key or id) when the limit store fails or cannot count a request (`src/lib/limits.ts`). The Hevy line records the status code, the API path without its query string and with any routine id replaced, so a routine is logged as `/v1/routines/:id`, and Hevy's error text sanitised to one printable line of at most 200 characters (`src/lib/hevy/safe-message.ts`), or "(no error text)" (`src/lib/hevy/client.ts`). It does not record tokens, request bodies, clip text or links. Anything else the hosting platform logs is outside this code; as with any website, its request log records the address of each page opened, which for `/add?url=…` includes the TikTok link and any text shared with it.
- Daily cap: 20 clips (and Suggest cues taps) per connected Hevy account per UTC day, counted on the server in Upstash Redis under a scrambled ID, so clearing cookies does not reset it (`src/lib/limits.ts`, `src/app/api/clip/route.ts`, `src/app/api/suggest-cues/route.ts`). The per-browser cookie count (`{ day, count, seen }` in a second cookie of its own; `seen` is the date of the last visit, which the daily sign-in renewal uses) is checked first without being used, and is the only count when no store is configured (`src/lib/extract.ts` `hasCapLeft` and `spendCap`, `src/lib/session.ts`). If a store is configured but fails, only half of a store's variable pair is set, or the session carries no Hevy user id or username, the app refuses paid calls ("can’t take new clips right now", HTTP 503) instead of falling back. A call uses one cookie count only once the server count lets it go ahead, so a refused call (over a limit, or the store down) uses none. An allowed call is counted before the TikTok fetch and the model call, so a link that is accepted but then fails still uses one; requests rejected earlier (not signed in, malformed body, not a TikTok address) do not. Disconnect keeps the count (`src/app/api/disconnect/route.ts`).

## Limits

20 clips (and Suggest cues taps) per connected Hevy account per UTC day, and 2,000 for the whole app (`DAILY_GLOBAL_CAP` changes it), counted on the server in Upstash Redis (`src/lib/limits.ts`). It is switched on by `KV_REST_API_URL` and `KV_REST_API_TOKEN` (or `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN`). With no store configured, the app uses the per-browser cookie count alone. If a store is configured but full or unreachable, or only half configured, clip reading and Suggest cues are refused until it recovers.

The routes that only talk to Hevy (`/api/templates`, `/api/routines`, `/api/save`, `/api/custom-exercise`) allow 300 signed-in requests per connected account per UTC day (`DAILY_REQUEST_CAP` changes it), counted in the same store under `req:u:<scrambled id>:<day>` (`src/lib/limits.ts` `takeRequestAllowance`). Over that they answer HTTP 429 `request-cap` without calling Hevy, and the page says "Too many requests today. Try again tomorrow." (a 429 from Hevy itself keeps "Hevy is asking us to slow down"). This count fails open: with no store, or a store that fails, these requests go through, so saving keeps working during a store outage.

## Run it locally

Prerequisites: Node.js 22 or newer. `package.json` has no `engines` field; `iron-session` in `package-lock.json` requires Node `>=22.13.0`.

```
npm ci
cp .env.example .env.local
```

Fill in the five variables in `.env.local`:

- `HEVY_CLIENT_ID`: the client id of your Hevy OAuth app, from Hevy's developer program.
- `HEVY_CLIENT_SECRET`: the client secret of that same OAuth app.
- `ANTHROPIC_API_KEY`: an API key from the Anthropic Console.
- `SESSION_SECRET`: a random string of at least 32 characters that encrypts the cookie. Generate it with `openssl rand -hex 32`.
- `APP_URL`: the address the app is served from, with no path: `http://localhost:3000` locally.

On the Hevy OAuth app, register the redirect URI `http://localhost:3000/api/oauth/callback` (the app builds it from `APP_URL`), and give the app the `modify-routine` and `modify-exercise` scopes.

Then:

```
npm run dev       # http://localhost:3000
npm test          # vitest run
npm run lint
npm run build
```

The session cookie is set with the `secure` flag (`src/lib/session.ts`); if the connection does not persist on `http://localhost:3000` in your browser, that is the first thing to check. `scripts/eval-clips.ts` (run by hand with `npx tsx scripts/eval-clips.ts`, needs `ANTHROPIC_API_KEY`) checks the extraction prompt against the model on saved TikTok page fixtures. `scripts/push-env.sh` copies the five variables from `.env.local` to the Vercel production environment and sets `APP_URL` to the live address.

## iPhone share menu

The page `/shortcut` on the live site (https://clip-to-hevy.vercel.app/shortcut) installs a Shortcut named "Share To Hevy" that sends a shared link to the app.
That page also lists the steps to build the shortcut by hand.

## Limits

- TikTok links only. Other links get a "not supported" message and the paste-text option.
- It reads the caption, on-screen text and TikTok's own subtitles when the video has them. It does not transcribe speech itself and does not watch the video, so a video that names its exercise only by movement, or only out loud with no subtitles, gives no result (the app says it could not tell which exercise and lets you type the name).
- When the video does not state sets and reps, the app defaults to 2 sets of 6 reps and labels this "not from the video". When it gives a rep range, the reps are left blank and the range is kept.
- Free Hevy accounts are limited to 4 routines and 7 custom exercises; these are Hevy's own rules as published by Hevy at the time of writing (December 2026), not something the code enforces. When Hevy refuses, the app shows Hevy's own message and keeps your edits on screen, so you can add to an existing routine instead.
- Hevy's API cannot attach images to exercises or delete custom exercises, so the app does neither.
- Until Hevy completes its review of the integration, the app works for 10 Hevy accounts; this is Hevy's rule as published at the time of writing (December 2026).
- The 20 clips per day cap is per connected Hevy account when the limit store is set up, and per browser otherwise (see "What is not stored").
- TikTok may block the hosting provider's requests; the app then reports it and offers the paste-text option.

## Project layout

```
src/app/              pages: home, /add (preview and save), /shortcut, /privacy
src/app/add/          the preview, edit and save flow
src/app/api/          route handlers: clip, suggest-cues, save, custom-exercise,
                      templates, routines, me, disconnect, oauth/start, oauth/callback
src/lib/              TikTok parsing and fetch, model calls, matching, notes, session and cap
src/lib/hevy/         Hevy OAuth, authenticated client, routine request building
tests/                Vitest tests; tests/fixtures holds TikTok page data and Hevy routine samples
scripts/              eval-clips.ts (prompt check), push-env.sh (Vercel env)
```

## Licence

MIT. See [LICENSE](LICENSE). The promo video in `public/` shows a TikTok by @madscientistofmuscle and is not covered by this licence.
