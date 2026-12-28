#!/usr/bin/env bash
# adapted from StrategyTester scripts/start.sh @ fe140d2
# Start of every session on a fresh Linux machine: tools, dependencies, the git hook, a short test.
set -euo pipefail
cd "$(dirname "$0")/.."
git config core.hooksPath .githooks
want=$(cat .node-version)
if [ "$(node -p 'process.versions.node.split(".")[0]' 2>/dev/null || echo 0)" != "${want%%.*}" ]; then
  dir=".tools/node-v$want-linux-x64"
  if [ ! -x "$dir/bin/node" ]; then
    mkdir -p .tools
    curl -fsSL "https://nodejs.org/dist/v$want/node-v$want-linux-x64.tar.xz" -o .tools/node.tar.xz
    curl -fsSL "https://nodejs.org/dist/v$want/SHASUMS256.txt" | grep " node-v$want-linux-x64.tar.xz\$" | sed 's#  .*#  .tools/node.tar.xz#' | sha256sum -c --quiet
    tar -xJf .tools/node.tar.xz -C .tools && rm .tools/node.tar.xz
  fi
  export PATH="$PWD/$dir/bin:$PATH"
  echo "Node $want jest w $dir. W tej powłoce: export PATH=\"$PWD/$dir/bin:\$PATH\""
fi
if ! command -v mkntfs >/dev/null || ! command -v dotnet >/dev/null; then
  apt-get update -qq
  apt-get install -y -qq ntfs-3g dotnet-sdk-10.0 >/dev/null
fi
[ -d node_modules ] && [ node_modules/.package-lock.json -nt package-lock.json ] || npm ci --no-audit --no-fund --loglevel=error
node scripts/check-context.mjs >/dev/null || { node scripts/check-context.mjs; exit 1; }
node scripts/kontrola-publikacji.mjs --wszystko
npx vitest run tests/unit --reporter=dot || { echo 'Test całości NIE przechodzi: napraw przed dalszą pracą.'; exit 1; }
echo; echo 'Gotowe. Następny krok: docs/postep.md, sekcja „Teraz”.'
