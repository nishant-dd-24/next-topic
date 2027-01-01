Files: src/ui/acts-settings.ts, tests/found/39-a-key-goes-only-to-its-service.test.ts

Every AI key that was neither OpenRouter's nor began with `AIza` was stored for Meta. Since 28 May 2026 Google makes only keys that begin with `AQ.`, so a new key of Google would have gone to Meta. Now a key is stored only for the service whose beginning it has: `sk-or-` OpenRouter, `AQ.` and `AIza` Google, `LLM_` Meta, as Meta's own page about keys says. Any other key, a GitHub token too, is stored nowhere and sent nowhere, and the field says so.
