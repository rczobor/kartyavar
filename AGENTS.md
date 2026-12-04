# kartyavar

An unofficial search and map for the places that accept the district card of
Budapest's 1st district (I. kerület, also called Budavár or the Castle
District), and no other district's. A static React site with no backend:
`pnpm scrape` writes the places to `src/data/` and the app ships them in its
bundle. The repository is public. [README.md](README.md) covers setup, the data
refresh and deploying.

- **`main` is the live site.** Every push to it deploys to production. Say so
  before merging or pushing there.
- **Run `pnpm check` before handing work off.** No check gates `main`, because
  the weekly refresh pushes straight to it.
- **The scrape calls live sites**: the district's and OpenStreetMap's geocoder.
  Run it only for data changes. Test parser changes against `scripts/fixtures/`.
- **Keep `e2e/` small**: add a test only for behaviour that needs a browser. The
  map isn't covered; check it by hand.
- **React Compiler memoizes every component and hook**, so write no `useMemo`,
  `useCallback` or `memo`. To keep a list cheap, give its row a component of its own,
  as `PlaceRow` does. The build fails on code the compiler can't handle; restructure it
  rather than opting out with `'use no memo'`.
- **Interface text is informal Hungarian.** Code, comments, commits and docs are
  English.
- **Phone and desktop are different layouts**: a pull-up sheet over the map,
  and a side panel from 48rem up. Check both.
- **A fresh worktree has no `.env.local`**, so the map area shows a notice
  instead of a map. The README covers the token.
