# kartyavar

An unofficial search and map for the places that accept the district card of
Budapest's 1st district (I. kerület, also called Budavár or the Castle
District), and no other district's. A static React site with no backend: a
scraper writes the places to `src/data/` and the app ships them in its bundle.
The repository is public.

[README.md](README.md) covers setup, the data refresh and deploying. Read it
first.

- **`main` is the live site.** Every push to it deploys to production. Say so
  before merging or pushing there.
- **No check gates `main`.** The weekly refresh pushes straight to it, so checks
  there stay optional. Run `pnpm test`, `pnpm lint`, `pnpm build` and
  `pnpm test:e2e` before handing work off.
- **`src/data/` is generated.** Change it by running `pnpm scrape`, never by
  hand: the weekly scrape overwrites it. To fix a wrong pin, address, category
  or website, or to remove a closed place, add it to `data/place-fixes.json`,
  then scrape. A place nobody has checked yet is published as `status: "new"`;
  list it in `data/checked.json` once it is confirmed.
- **The scrape calls live sites**: the district's and OpenStreetMap's geocoder.
  Run it for data changes. Test parser changes against `scripts/fixtures/`.
- **Logic tests are Vitest on plain `.ts` files.** Move logic worth testing out
  of components, as `src/places.ts` does, instead of adding a browser-like test
  environment.
- **`e2e/` holds a few Playwright tests** of the main things people do on the
  site. Keep it small: add one only for behaviour that needs a browser. The
  weekly refresh changes the data, so never write a place's name or the number
  of places into a test. The map isn't covered; check it by hand.
- **React Compiler memoizes every component and hook**, so write no `useMemo`,
  `useCallback` or `memo`. To keep a list cheap, give its row a component of its own,
  as `PlaceRow` does. The build fails on code the compiler can't handle; restructure it
  rather than opting out with `'use no memo'`.
- **Colours live in two places.** `src/index.css` holds the `light-dark()`
  tokens, so components use no `dark:` variants. Map layers can't read CSS, so
  `THEMES` in `src/MapView.tsx` repeats the ones the map uses. Keep them in
  sync.
- **Interface text is Hungarian**, informal. Code, comments, commits and docs
  are English.
- **Phone and desktop are different layouts**: a pull-up sheet over the map, and
  a side panel from 48rem up. Check both.
- **A fresh worktree has no `.env.local`**, so the map area shows a notice
  instead of a map. The README covers the token.
