Files: src/app/app.ts, tests/found/29b-now-shows-the-stored-draft.test.ts

Now shows the draft as it is stored
After going back to Now, its box showed an older draft or none, until the app was started again. The state of the app holds a copy of the typed text. It was renewed only when the phase or the question of the lesson changed, never by typing, and reading the storage again on the way back would still have come too early, because a letter is stored a moment later. Now the copy comes from the open lesson itself and follows every letter. So Now shows the same text after the back gesture, the back button and a tab, and an empty box once the text was cleared.
