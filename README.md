# Next Topic

A small app for one person: it asks a question on an engineering topic, reads the answer, and brings the topic back when it is due. It runs as an Android app and, with the same code, as a page in a browser.

It has no server. Lessons are plain files in a private repository of the person who uses it. Keys stay on the device.

- `src/core/` decides everything: what an answer was, when a topic is due, what comes next. No storage, no network.
- `src/io/` talks to the storage, GitHub, the AI services and Android.
- `src/app/` ties them together. `src/ui/` shows it.
- `tests/cases.json` holds histories whose results were worked out by hand.
- `node tools/gate.mjs NN` runs every check up to step NN.

`AGENTS.md` holds the rules for anyone, person or program, who changes this code.
