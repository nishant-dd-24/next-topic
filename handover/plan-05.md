Files: tools/check_apk.py, tools/scan_repo.py, tests/found/01-new-google-keys-are-noticed.test.ts, checks/protected.sha256

The search for keys knows Google's new keys
Since 28 May 2026 Google makes keys that begin with `AQ.`, about 53 characters long. The search of the history and the check of the .apk knew only the old ones that begin with `AIza`, so a new one would have gone out unnoticed. Now both look for `AQ.` with at least 40 characters behind it. It counts only where no letter, digit, `_` or `-` stands before it: otherwise a signed token whose middle part happens to end in `AQ` would be taken for a key.
