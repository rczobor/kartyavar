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

`pnpm test`, `pnpm typecheck` and `pnpm lint` are the quick checks, and `pnpm check` runs everything. `pnpm test:e2e` builds the
site without a map token and tests it in Chromium, at phone and desktop sizes. It needs a
browser, installed once and again after a Playwright update:

    pnpm exec playwright install --only-shell chromium

CI runs all of them. None of them covers the map, so check changes to it by hand.

## Refresh the data

    pnpm scrape

Rewrites `src/data/places.json` (about a minute; one extra second per new address).

- The run refuses to write if it finds far fewer places than last time, since that usually
  means the source page is down or has changed. `pnpm scrape --force` overrides it.
- `data/geocache.json` maps each address to the coordinates the geocoder found, so only
  new addresses are looked up.
- `data/place-fixes.json` is where a mistake in the official list is corrected by hand.
  Add the place's `id` (as in `src/data/places.json`) with a `why` and any of `coords`,
  `address`, `categories`, `discount` and `web`, then rerun. Only the fields given are replaced, and
  they win over the source and the geocoder. `"web": null` drops a dead link,
  `"partialDiscount": true` marks a discount on only some things (its `discount` text must
  say which), so the list shows "részleges" instead of the percentage.
  `"unsure": true` marks a place that may be gone, and `"remove": true` drops a place the
  list still carries, such as one that has closed.
- `data/checked.json` lists the ids of places someone has checked. A place the official
  list adds later is in neither file, so it is published with `status: "new"` and the
  weekly run opens an issue asking for a check. Add its id here once it is confirmed.
- How the source site works is described at the top of `scripts/scrape.ts`.

The official list is not well kept, so the refresh never overrides the two hand-kept files:
it re-reads the list and reapplies them every time. If a new place takes the name of one in
`data/place-fixes.json`, both get new ids. The refresh then stops without writing anything
until you move the fix to the right one, and the error lists the new ids. An address fix
also moves the pin, unless the fix gives `coords` itself.

`.github/workflows/refresh-data.yml` runs the scrape every Monday and commits the result.
It can also be started by hand from the repository's Actions tab, on `main` only.

Only admins can update `main`, so the workflow pushes with the `Weekly data refresh` deploy
key. Its private half is the `REFRESH_DEPLOY_KEY` secret in the `data-refresh` environment,
which only accepts runs from `main`. An admin must add any replacement key, because GitHub
treats the key's pushes as theirs.

## Pull request reviews

`.github/workflows/claude-review.yml` has Claude review each ready pull request and every
later push to it, except Renovate's and those from forks. GitHub does not start it while
a pull request has merge conflicts; the push that resolves them does. It is paid for by the
`ANTHROPIC_API_KEY` repository secret and stops itself at about $3 a review. If the
credits run out the check fails, which blocks nothing. To use API credits that come with a
Claude plan, the key must be from the Console organization linked to that plan.

## Deploy

The site is static files on Cloudflare Workers (`wrangler.jsonc`). Cloudflare builds and
deploys on every push to `main`, including the weekly data commit.

An app left open loads the new version when someone returns to it after five minutes or more
(`src/update.ts`).

- Build command: `pnpm build`
- Deploy command: `npx wrangler deploy`
- Build variable: `VITE_MAPBOX_TOKEN`, the same public token as in `.env.local`

Node comes from `.node-version` and pnpm from `packageManager` in `package.json`.
