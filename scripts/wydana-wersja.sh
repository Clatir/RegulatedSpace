#!/usr/bin/env bash
# Downloads the installer of a published version lower than the one in package.json, checks it against the sums of its
# release and prints „wersja=<number>”. Usage: scripts/wydana-wersja.sh <najstarsza|ostatnia> <folder>   (needs GH_TOKEN)
set -euo pipefail
repo=Clatir/RegulatedSpace
setup=RegulatedSpace-Setup.exe
this=$(node -p "require('./package.json').version")
versions=$(gh api "repos/$repo/releases?per_page=100" --jq '.[] | select(.draft or .prerelease | not) | .tag_name | ltrimstr("v")' | sort -V | tr -d '\r' | awk -v t="$this" '$0 == t { exit } { print }')
case "$1" in
  najstarsza) version=$(head -n 1 <<< "$versions") ;;
  ostatnia) version=$(tail -n 1 <<< "$versions") ;;
  *) echo "najstarsza albo ostatnia" >&2; exit 1 ;;
esac
[ -n "$version" ] || { echo "::error::Nie ma wydania starszego niż $this." >&2; exit 1; }
mkdir -p "$2"
gh release download "v$version" --repo "$repo" --pattern "$setup" --pattern SHA256SUMS.txt --dir "$2" --clobber
(cd "$2" && tr -d '\r' < SHA256SUMS.txt | sha256sum --check --strict) >&2
echo "wersja=$version"
