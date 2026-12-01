# Budavári Kerületkártya elfogadóhelyek

A faster search, filter and map for the places that accept the district card of Budapest's
1st district (I. kerület, also called Budavár or the Castle District):
https://kartyavar.czobor94.workers.dev

No other district's card is covered. Unofficial; the data comes from
https://keruletkartya.budavar.hu/elfogadohelyek/elfogadohelyek-listaja.

## Develop

    pnpm install
    pnpm dev

The map needs a public Mapbox token (it starts with `pk.`) in `.env.local`, which git ignores:

    VITE_MAPBOX_TOKEN=pk.…

The token ships to every visitor's browser, so restrict it to the site's address in the
Mapbox account settings. Without a token the list still works and the map area says so.

`pnpm test`, `pnpm typecheck` and `pnpm lint` are the checks.

## Refresh the data

    pnpm scrape

Rewrites `src/data/places.json` (about a minute; one extra second per new address).

- The run refuses to write if it finds far fewer places than last time, since that usually
  means the source page is down or has changed. `pnpm scrape --force` overrides it.
- `data/geocache.json` maps each address to the coordinates the geocoder found, so only
  new addresses are looked up.
- `data/pin-fixes.json` is where a wrong or missing pin is fixed by hand: add the address
  exactly as listed, with `lat`, `lng` and a `why`, and rerun. Fixes win over the geocoder.
  An optional `address` replaces the listed address text when the official list has it wrong.
- How the source site works is described at the top of `scripts/scrape.ts`.

`.github/workflows/refresh-data.yml` runs the scrape every Monday and commits the result.
It can also be started by hand from the repository's Actions tab, on `main` only.

Only admins can update `main`, so the workflow pushes with the `Weekly data refresh` deploy
key. Its private half is the `REFRESH_DEPLOY_KEY` secret in the `data-refresh` environment,
which only accepts runs from `main`. An admin must add any replacement key, because GitHub
treats the key's pushes as theirs.

## Deploy

The site is static files on Cloudflare Workers (`wrangler.jsonc`). Cloudflare builds and
deploys on every push to `main`, including the weekly data commit.

- Build command: `pnpm build`
- Deploy command: `npx wrangler deploy`
- Build variable: `VITE_MAPBOX_TOKEN`, the same public token as in `.env.local`

Node comes from `.node-version` and pnpm from `packageManager` in `package.json`.
