# Play stats (doc 13.9, plan in docs/PLAY_STATS.md)

A small Cloudflare Worker that collects anonymous play stats from the game and shows them to the owner.
Separate from the relay (`relay/`), so it can never break connecting.
Live at https://hbcg-stats.mohammad-ayeshh.workers.dev/ (once deployed).

- `POST /e`: the game sends small event batches here (`src/net/stats.ts`). Checked by `src/validate.js`.
- `GET /stats`: the owner's page. It asks for the stats password (the `STATS_KEY` secret).
- Every day at 04:00 UTC it deletes stats older than 12 months.
- Data: a D1 database `hbcg-stats`, tables in `schema.sql`. The IP address is never stored, only the country.

## First setup (once, in PowerShell use `npx.cmd`, from this folder)
1. `npx wrangler@4 d1 create hbcg-stats` and copy the `database_id` it prints into `wrangler.toml`.
2. `npx wrangler@4 d1 execute hbcg-stats --remote --file=schema.sql`
3. `npx wrangler@4 secret put STATS_KEY` and type the password you'll use on the stats page (only you know it).
4. `npx wrangler@4 deploy`

## Change something
- Deploy: `npx wrangler@4 deploy`. Test the checker: `npm run check:stats` (in the main folder).
- New website address? Add it to `ALLOWED` in `src/index.js` (same list as the relay) and deploy.
- New event? Add it to `EVENTS` in `src/validate.js`, the table in `docs/PLAY_STATS.md`, and the privacy page.

## Try it on the computer
1. `npx wrangler@4 d1 execute hbcg-stats --local --file=schema.sql`
2. Make `stats/.dev.vars` (not committed) with one line: `STATS_KEY=anything-for-testing`
3. `npx wrangler@4 dev` → http://localhost:8787/stats. The dev game (`npm run dev`) sends here.
4. Look at the rows: `npx wrangler@4 d1 execute hbcg-stats --local --command "SELECT * FROM events ORDER BY t DESC LIMIT 20"`
