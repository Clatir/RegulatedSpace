#!/usr/bin/env bash
# Puts a job's results (logs, screenshots, small synthetic images) on the branch ci-wyniki, in a folder of its own.
# Ordinary commits only, never a forced push: parallel jobs retry on top of each other's commit.
# Usage: scripts/ci-wyniki.sh <folder with results> <name>   (needs GH_TOKEN, GITHUB_REPOSITORY)
set -euo pipefail
src=$1; name=$2
[ -d "$src" ] || { echo "Brak folderu $src – nic do zapisania."; exit 0; }
src=$(cd "$src" && pwd)
url="https://x-access-token:${GH_TOKEN}@github.com/${GITHUB_REPOSITORY}.git"
work=$(mktemp -d)
if ! git clone -q --depth 1 --branch ci-wyniki "$url" "$work/r" 2>/dev/null; then
  git init -q -b ci-wyniki "$work/r"
  git -C "$work/r" remote add origin "$url"
fi
cd "$work/r"
git config user.name 'RegulatedSpace CI'
git config user.email 'ci@users.noreply.github.com'
git config core.autocrlf false
for try in 1 2 3 4 5 6; do
  rm -rf "$name"; mkdir -p "$name"; cp -r "$src/." "$name/"
  echo "${GITHUB_SHA:-} bieg ${GITHUB_RUN_ID:-}" > "$name/commit.txt"
  git add -A
  git diff --cached --quiet && { echo "Bez zmian."; exit 0; }
  git commit -qm "Wyniki: $name (${GITHUB_RUN_ID:-})"
  if git push -q origin ci-wyniki; then echo "Zapisano ci-wyniki/$name"; exit 0; fi
  sleep $((try * 3))
  git fetch -q --depth 1 origin ci-wyniki && git reset -q --hard FETCH_HEAD
done
echo "::warning::Nie udało się zapisać wyników $name na ci-wyniki."
