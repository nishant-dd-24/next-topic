#!/usr/bin/env bash
# Step 03, run once by the owner: makes the key that signs every version of the app.
# You type the password three times: twice to set it, once to read the public part back.
# If the last part fails, run it again: it never makes a second key.
set -euo pipefail
umask 077
cd "$(dirname "$0")/.."
home="${NEXT_TOPIC_SIGNING:-$HOME/.next-topic-signing}"
[ ! -e signing-cert.sha256 ] || { echo "STOP: signing-cert.sha256 exists already, so the key is made"; exit 1; }
mkdir -p "$home"
if [ -e "$home/key.p12" ]; then
  echo "A key exists already at $home/key.p12. Only its public part is read."
else
  keytool -genkeypair -keystore "$home/key.p12" -storetype PKCS12 -alias nexttopic \
    -keyalg RSA -keysize 4096 -validity 36500 -dname "CN=Next Topic"
fi
echo "Type the password once more, to read the public part:"
public="$(keytool -exportcert -rfc -keystore "$home/key.p12" -alias nexttopic)" || { echo "STOP: wrong password. Run this again"; exit 1; }
sum="$(printf '%s\n' "$public" | sed -n '/BEGIN CERTIFICATE/,/END CERTIFICATE/p' | grep -v CERTIFICATE | tr -d '\r' | base64 --decode | sha256sum | cut -d' ' -f1)"
[ "$sum" != e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855 ] || { echo "STOP: nothing was read"; exit 1; }
printf '%s\n' "$sum" > signing-cert.sha256
chmod 644 signing-cert.sha256
echo "Key: $home/key.p12. Its public mark is in signing-cert.sha256 and belongs in the repository."
echo "Now make the two copies, before you do anything else."
