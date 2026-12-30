#!/usr/bin/env bash
# Fetches the .apk that GitHub's machines built for this commit, checks it, and lets you sign it.
# Usage: bash tools/release.sh           You type the password of the signing key when it asks.
set -euo pipefail
stop() { echo "STOP: $1" >&2; exit 1; }
cd "$(dirname "$0")/.."
here="$(pwd)"
for tool in gh git zipalign apksigner python3; do command -v "$tool" > /dev/null || stop "$tool is missing"; done
[ -z "$(git status --porcelain)" ] || stop "there are changes that aren't committed"
[ "$(tail -1 "handover/$(cat handover/now.txt)-gate.txt")" = PASSED ] || stop "something is still parked or missing: $(tail -1 "handover/$(cat handover/now.txt)-gate.txt"). See OWNER-QUEUE.md"
commit="$(git rev-parse HEAD)"
git fetch --quiet origin main
[ "$(git rev-parse origin/main)" = "$commit" ] || stop "this commit isn't the newest one on GitHub"
for flow in check apk android-test; do
  how="$(gh run list --workflow "$flow.yml" --commit "$commit" --limit 1 --json conclusion --jq '.[0].conclusion // "missing"')"
  [ "$how" = success ] || stop "$flow: ${how:-still running}. If it is missing: gh workflow run $flow.yml --ref main"
done
. ./version.properties
out="${NEXT_TOPIC_RELEASES:-$HOME/Code/JS/next-topic-releases}"
mkdir -p "$out"
[ ! -e "$out/next-topic-$name.apk" ] || stop "version $name exists already in $out. Raise both lines in version.properties first"
for old in "$out"/next-topic-*.code; do
  [ -e "$old" ] || continue
  [ "$(cat "$old")" -lt "$code" ] || stop "version number $code isn't higher than $(cat "$old")"
done
work="$(mktemp -d)"
trap 'rm -r -- "${work:?}"' EXIT
run="$(gh run list --workflow apk.yml --commit "$commit" --limit 1 --json databaseId --jq '.[0].databaseId')"
gh run download "$run" --name "apk-$commit" --dir "$work"
file="$(find "$work" -name app-release-unsigned.apk)"
[ -f "$file" ] || stop "the download holds no app-release-unsigned.apk"
cd "$out"
bash "$here/tools/sign.sh" "$file" "$commit" "$code" "$name"
printf '%s\n' "$code" > "$out/next-topic-$name.code"
echo "In $out. Install: adb install -r $out/next-topic-$name.apk"
