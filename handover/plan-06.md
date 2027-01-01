Files: tools/check_apk.py, tools/scan_repo.py, tests/found/01-new-google-keys-are-noticed.test.ts, checks/protected.sha256

The search for keys misses no new Google key because of what stands before it
Note 05 let `AQ.` count only where no letter, digit, `_` or `-` stands before it. In the compiled code of an .apk the byte before a text is its length, and for a key of 53 characters that byte is the digit 5. In source code a line end is written as a backslash and an n. Both would have hidden a real key. Now what stands before it doesn't matter. A signed token whose middle part happens to end in `AQ` is noticed too: that is rare, and such a token doesn't belong here either.
