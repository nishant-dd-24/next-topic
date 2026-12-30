Files: src/core/notes.ts, tests/found/43-pasted-notes-are-split-only-on-n-so-unic-1.test.ts

`readNotes` split pasted text only at `\n`, so a label after a Unicode line or paragraph separator (U+2028, U+2029) stayed part of the line before it and an answer could be lost.
