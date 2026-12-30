Files: src/app/app.ts, tests/found/43-askbox-serializes-calls-but-does-not-ded-15.test.ts
What was wrong: `app.askBox` only put calls in a row, so a second tap on Ask while the first was still on its way sent the same question again as a second paid request; it now gets the session of the first.
