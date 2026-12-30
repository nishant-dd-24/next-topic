Files: src/core/notes.ts, tests/found/43-flatline-replaces-cr-and-lf-but-leaves-2.test.ts

`flatLine` replaced only CR and LF, so U+2028 and U+2029 inside a value of the chat prompt stayed line ends instead of becoming blanks.
