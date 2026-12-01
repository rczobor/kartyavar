#!/usr/bin/env bash
# Posts Claude's review of a pull request: one inline comment per problem, and one summary
# comment that each later review replaces.
# Takes the review as a JSON file in the shape claude-review.yml asks for. Needs the gh CLI
# with GH_TOKEN, GH_REPO, PR_NUMBER and HEAD_SHA set; the Claude review workflow runs it.
set -euo pipefail

review=$1

comments=$(jq -c --arg commit "$HEAD_SHA" '
  {P0: "red", P1: "orange", P2: "yellow", P3: "lightgrey"} as $colours
  | .problems[]
  | {commit_id: $commit, side: "RIGHT", path, line, body:
      "<sub><sub>![\(.priority)](https://img.shields.io/badge/\(.priority)-\($colours[.priority])?style=flat)</sub></sub> **\(.title)**\n\n\(.body)"}
' "$review")

# GitHub refuses a comment on a line outside the diff. The summary carries those in full,
# so no problem is lost.
unplaced=''
while IFS= read -r comment; do
  if [ -z "$comment" ]; then continue; fi
  if ! gh api "repos/$GH_REPO/pulls/$PR_NUMBER/comments" --input - --silent <<< "$comment"; then
    unplaced+=$(jq -r '"\n\n`\(.path):\(.line)` \(.body)"' <<< "$comment")
  fi
done <<< "$comments"

jq -r --arg commit "${HEAD_SHA:0:7}" --arg unplaced "$unplaced" '
  (.problems | length) as $count
  | "### Claude review · " + (
      if $count == 0 then "✅ No new problems found"
      elif $count == 1 then "⚠️ 1 problem"
      else "⚠️ \($count) problems" end),
    "Reviewed commit `\($commit)`",
    "",
    .summary,
    (if $count > 0 then
      "",
      "| Priority | Problem | Where |",
      "| --- | --- | --- |",
      (.problems[] | "| \(.priority) | \(.title | gsub("\\|"; "\\|")) | `\(.path):\(.line)` |")
    else empty end),
    (if $unplaced != "" then $unplaced else empty end),
    "",
    "<details><summary>What I checked</summary>",
    "",
    (.checked[] | "- \(.)"),
    "",
    "</details>"
' "$review" | gh pr comment "$PR_NUMBER" --edit-last --create-if-none --body-file -
