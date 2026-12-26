# Cloudflare Pages

AnimeCosmic is a static site with two server-side catalog/player proxies. The static files are assembled into `dist/`; the Pages Function source stays in the root `functions/` directory and imports its shared handlers from `cloudflare/`.

## Local Pages preview

Install Node.js, then run:

```sh
npm run pages:dev
```

This builds the static files and starts Wrangler's Pages preview with the Functions enabled. On Windows, `start-pages-dev.bat` runs the same command.

## Cloudflare Pages Git build

Connect the repository to a Pages project and set:

- Root directory: repository root
- Build command: `npm run build`
- Build output directory: `dist`

Pages detects the root `functions/` directory and deploys the API handlers along with the static output. The root URL redirects to `/home/index.html`.

## Wrangler deployment

After authenticating with Wrangler, build and deploy from this project root:

```sh
npm run build
npx wrangler pages deploy dist --project-name <your-pages-project-name>
```

For TMDB hero backdrops, create a TMDB API Read Access Token and add it to the Pages project as the encrypted secret `TMDB_READ_ACCESS_TOKEN` for both Preview and Production. For local development, put `TMDB_READ_ACCESS_TOKEN=your-token` in a root `.dev.vars` file; Wrangler Pages preview and `dev-server.js` both read it automatically. `.dev.vars` is git-ignored and blocked from static serving. The token is only used by the server-side catalog function and is never sent to the browser.

For Watch2Gether rooms, generate an API key in your Watch2Gether account (**Edit Profile → New** at the bottom) and save it as the encrypted secret `W2G_API_KEY` in Cloudflare Pages (or `W2G_API_KEY=your-key` in `.dev.vars` locally). The key stays strictly server-side; room chat works directly inside the opened Watch2Gether room URL.

For cross-device real-time chat and live control sync directly inside `/watch2gether/room.html`, deploy the companion Durable Objects Worker:

```sh
cd workers/w2g-room-worker
npx wrangler deploy
```

Then in Cloudflare Pages (**Settings → Bindings → Add → Durable Object**), add a binding named **`W2G_ROOM`** pointing to **`WatchPartyRoom`** on `animecosmic-w2g-room-worker` (for both Preview and Production), and redeploy Pages.

Use the existing Pages project name. Pages Functions are not compiled by dashboard drag-and-drop uploads; deploy through Git integration or Wrangler.

## API routes

- `/catalog-meta/anikoto/recent-anime`
- `/catalog-meta/anikoto/series/:id`
- `/catalog-meta/reanime/flix/:anilistId/:episode`
- `/catalog-meta/tmdb/backdrop`
- `/api/w2g/rooms/create` (`POST`)
- `/api/w2g/rooms/:streamkey/sync` (`POST`)
- `/api/w2g/rooms/:streamkey/playlist` (`POST`)
- `/api/room/:roomId/ws` (`WebSocket` via `W2G_ROOM` Durable Object)
- `/api/room/:roomId/init` (`POST` via `W2G_ROOM` Durable Object)

The AniKoto catalog endpoints use Cloudflare's edge Cache API with the same fresh/stale windows as the local server. The Re:ANIME endpoint keeps the existing MAL/AniList lookup and only returns validated FlixCloud embed links.
