# Next Topic: design brief

- **Product:** one person learns computer science in short sittings, by answering questions. Android app and laptop page, same code. Type of surface: a tool.
- **Main task per page:** Now: answer the question. Lesson: answer the next one. Topics: put a topic on the list. Notebook: find an own sentence. Settings: change one thing and leave.
- **Direction:** it looks like one of the phone's own apps. Charcoal grounds, grouped lists, one large plain sentence on a page, and hardly any colour. Colour means "tap here" or "this needs you".
- **Three themes,** chosen in Settings: **Charcoal** (default), **Rosewood** (the owner's desktop colours, question and answer in one card), **Gold** (black, pale gold, lines instead of boxes). Each has night and daylight.
- **Type:** Ubuntu Sans for Charcoal and Rosewood, IBM Plex Sans for Gold, Ubuntu Sans Mono for code only. Question 24 to 29, title 27 to 33, text 16, second line 14 to 15, bar 12.
- **Colour, shape, space, motion:** in `tokens/themes.json`, nowhere else. Steps of 4, 8, 12, 16, 24, 32, 48. Motion 120 and 200 ms, only movement and transparency, none with reduced motion.
- **The one thing to remember it by:** the part markers. Full: without help. Half: with help. Outline: open. Empty: not yet. The words always stand beside them.
- **Icons:** 15 line icons of 1.75, from `tokens/icons.json`. App icon: an n with one dot.
- **Voice:** plain verbs, whole sentences, no praise, no apology. A button says what it does.
- **Defaults rejected:** bottom sheet with a chat (the question gets lost) → one question always in view. Streaks and rings → markers and plain dates. Accent colour everywhere → one button. Pills for states → words.
- **Allowed exceptions:** near-black grounds (they match the phone's icon shade). Rosewood's button against the field has 2.6 to 1 at night, and its label 4.8 to 1. Rows in boxes in two themes (grouped lists, as in Android's own settings).
