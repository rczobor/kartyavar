#!/usr/bin/env bash
# Opens one reminder issue for each place the official list has added and nobody has
# checked yet. The title carries the place id, so an issue with the same title in any
# state means that place was already raised, and closing an issue does not bring it back
# the next week.
# Needs the gh CLI with GH_TOKEN set; the weekly refresh runs it.
set -euo pipefail

existing=$(gh issue list --state all --limit 1000 --json title --jq '.[].title')

node scripts/new-places.ts | while IFS=$'\t' read -r id name address; do
  title="Check new place: $name ($id)"
  if grep -Fxq -- "$title" <<< "$existing"; then continue; fi
  gh issue create --title "$title" --body "The official list now includes **$name** (${address:-no address given}), and nobody has checked it yet. The site shows it marked as new.

Check that it exists, is open, and that its details are right. Then either:

- add \`$id\` to \`data/checked.json\`, or
- give it an entry in \`data/place-fixes.json\` to correct or remove it."
done
