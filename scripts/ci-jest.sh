#!/usr/bin/env bash
# Are there any test files for this CI job yet? Writes `jest=true|false` to the step's outputs. A job without them says so
# in its log, as an annotation and in the summary – a green job alone would read as „passed”.
# Usage: scripts/ci-jest.sh <what the job tests> <file or pattern>...
set -euo pipefail
shopt -s nullglob globstar
name=$1; shift
found=()
# The patterns expand here, unquoted on purpose; a plain path that does not exist stays as text, hence -e.
for pattern in "$@"; do for f in $pattern; do [ -e "$f" ] && found+=("$f"); done; done
if [ "${#found[@]}" -gt 0 ]; then
  echo "$name: ${found[*]}"
  echo "jest=true" >> "${GITHUB_OUTPUT:-/dev/stdout}"
else
  echo "::notice title=Pominięte::$name – nie ma jeszcze plików: $*. Nic nie zostało sprawdzone."
  echo "**$name: pominięte**, nie ma jeszcze plików \`$*\`" >> "${GITHUB_STEP_SUMMARY:-/dev/stdout}"
  echo "jest=false" >> "${GITHUB_OUTPUT:-/dev/stdout}"
fi
