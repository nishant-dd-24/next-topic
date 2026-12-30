Files: src/app/trying.ts, tests/found/43-the-paid-test-question-limit-check-uses-1.test.ts

`testQuestion` checked the monthly limit without the recorded and pending costs of the open lesson, so a paid test question could be sent although it would pass the limit.
