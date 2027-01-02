Files: src/app/app.ts, tests/found/40-the-new-key-of-a-service-stays.test.ts

The new key of a service that is added again stays
The app deletes the key of an address whose service was taken back. When such a service is added again, its key is stored a moment before the service is on the list. If the app looked for such keys just then, it deleted the new one, and the service said that its key isn't on this device. GitHub's run showed it once, in one of three time zones. Now an address is left alone while a service is being saved there, and the app asks again right before it deletes a key.
