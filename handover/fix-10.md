Files: src/app/app.ts, tests/found/43-after-all-three-other-topics-have-been-s-17.test.ts
What was wrong: the app read the small things anew only when the lesson's phase changed, so after a hint or a skip, which change what stands on the table without changing the phase, `kept` (and after a skip `sync.unsent`) stayed as before.
