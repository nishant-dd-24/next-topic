#!/usr/bin/env bash
# Checks and signs one .apk. Usage: sign.sh UNSIGNED.apk COMMIT CODE NAME
# You type the password when it asks. It is never an argument, a file or a variable.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
in="${1:?file}"; commit="${2:?commit}"; code="${3:?version number}"; name="${4:?version name}"
home="${NEXT_TOPIC_SIGNING:-$HOME/.next-topic-signing}"
pinned="$here/../signing-cert.sha256"
out="next-topic-$name.apk"

[ -f "$home/key.p12" ] || { echo "STOP: no signing key at $home/key.p12"; exit 1; }
[ -s "$pinned" ] || { echo "STOP: signing-cert.sha256 is missing or empty"; exit 1; }
[ -s "$home/forbidden.txt" ] || { echo "STOP: no list of private names at $home/forbidden.txt"; exit 1; }
python3 -I -c 'import json,sys; sys.exit(1 if json.load(open(sys.argv[1]))["items"] else 0)' "$here/../checks/parked.json" || { echo "STOP: something is still parked, see checks/parked.json. Nothing is signed until it is settled"; exit 1; }
[ ! -e "$out" ] || { echo "STOP: $out exists already. Every release needs a new version name"; exit 1; }

python3 -I "$here/check_apk.py" "$in" --commit "$commit" --code "$code" --name "$name" --forbidden "$home/forbidden.txt"

work="$(mktemp -d)"
trap 'rm -r -- "${work:?}"' EXIT
zipalign -p 4 "$in" "$work/aligned.apk"
apksigner sign --ks "$home/key.p12" --ks-key-alias nexttopic --min-sdk-version 33 \
  --v1-signing-enabled false --v2-signing-enabled true --v3-signing-enabled true \
  --out "$work/signed.apk" "$work/aligned.apk"
zipalign -c -p 4 "$work/signed.apk"
seen="$(apksigner verify --min-sdk-version 33 --print-certs "$work/signed.apk" | sed -n 's/^Signer #1 certificate SHA-256 digest: //p')"
[ "$seen" = "$(tr -d '[:space:]' < "$pinned")" ] || { echo "STOP: signed with another key than the first release"; exit 1; }
mv "$work/signed.apk" "$out"
sha256sum "$out"
echo "Signed. Install it with: adb install -r $out"
