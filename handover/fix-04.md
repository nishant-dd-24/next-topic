Files: src/app/trying.ts, src/app/app.ts, tests/found/43-the-trial-is-cleared-before-app-savemode-3.test.ts

`runTrial` cleared the stored trial before `app.saveModels` had succeeded, so a failed save lost the finished trial (`app.alone` now also waits for the state update, which would otherwise still show the cleared trial when `runTrial` returns).
