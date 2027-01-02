#!/usr/bin/env bash
# Step 42: prints every place in the code that touches the network, keys, foreign text or other programs.
# It judges nothing. The page of step 42 says for each number what may stand there. Usage: bash tools/security.sh
set -uo pipefail
cd "$(dirname "$0")/.."
command -v git > /dev/null && command -v node > /dev/null || { echo "STOP: git or node is missing"; exit 1; }
planted="$(mktemp -d)"
trap 'rm -r -- "${planted:?}"' EXIT
# One line for each pattern below. If a pattern doesn't find its line, it would find nothing in the real code either
cat > "$planted/bad.tsx" <<'BAD'
await fetch(url); new WebSocket(url);
const where = 'https://example.org/x';
{ cache: 'default', credentials: 'include', mode: 'no-cors', redirect: 'follow' }
<a target="_blank">; window.open(url); location.href = url;
await keys.get('google'); phone.keyGet({ name: 'google' });
console.log(key);
localStorage.setItem('a', key); channel.postMessage(key); new BroadcastChannel('x');
box.innerHTML = text;
<a href={link} style={{ color }}>
new RegExp(word);
execFile('sh'); spawn('sh', { shell: true });
readAddress(text);
git(desk, 'push', '--force'); git(desk, 'reset', '--hard');
BAD
cat > "$planted/Bad.java" <<'BAD'
Log.d("x", key); e.printStackTrace();
BAD
empty=0
look() { # number, title, pattern, places...
  local number="$1" title="$2" pattern="$3"; shift 3
  if ! grep -rqE -- "$pattern" "$planted"; then echo "STOP: pattern $number finds nothing, not even the planted line"; exit 1; fi
  printf '\n## %s. %s\n' "$number" "$title"
  grep -rnE -- "$pattern" "$@" || { echo "(nothing)"; empty=$((empty + 1)); }
}
look 1 "Places that call the network" 'fetch\(|XMLHttpRequest|WebSocket|EventSource|sendBeacon|importScripts|new Worker' src
look 2 "Addresses in the code" "https?://[^\"' )]+" src
printf '\n## 3. The security rule of the built page\n'
npx vite build --logLevel=error && { grep -o 'content="default-src[^"]*"' dist/index.html || echo "(nothing)"; }
look 4 "How requests are sent" 'referrerPolicy|credentials|cache:|mode:|redirect:' src
look 5 "Links and ways out of the page" 'target=|window\.open|location\.(href|assign|replace)|location =' src
look 6 "Places that read a key" 'keys\.get\(|keyGet\(' src
look 24 "Where the address of an added service is checked" 'readAddress\(' src
look 7 "Printing" 'console\.|\balert\(|\bdebugger\b' src tools/phone.ts tools/laptop
look 8 "Storage and messages of the browser" 'localStorage|sessionStorage|document\.cookie|postMessage|BroadcastChannel' src
look 11 "Text that could become part of the page" 'innerHTML|outerHTML|insertAdjacentHTML|srcdoc|DOMParser|document\.write|new Function|eval\(|createContextualFragment' src
look 12 "Values in addresses, pictures and styles" 'href=\{|src=\{|style=\{' src
look 13 "Patterns built from text" 'new RegExp\(' src tools/phone.ts tools/laptop
look 15 "Other programs" 'exec|spawn|shell' tools/phone.ts tools/laptop
look 16 "Git commands that change something" "'(push|reset|checkout|clean|rebase|update-ref|commit|merge)'|force|\+HEAD" tools/phone.ts tools/laptop
printf '\n## 18. Packages inside the app\n'; npm ls --omit=dev --depth=0
printf '\n## 19. Signatures of the packages\n'; npm audit signatures
printf '\n## 20. Known holes\n'; npm audit --omit=dev | tail -25
printf '\n## 21. What Android lets in\n'; grep -nE 'exported|permission|usesCleartext|allowBackup' android/app/src/main/AndroidManifest.xml
look 22 "Android's log" 'Log\.|System\.out|printStackTrace' android/app/src/main/java
printf '\n## 23. The whole history\n'; python3 -I tools/scan_repo.py --forbidden "${NEXT_TOPIC_SIGNING:-$HOME/.next-topic-signing}/forbidden.txt"
printf '\nEvery pattern found its planted line. %s of them found nothing in the real code.\n' "$empty"
