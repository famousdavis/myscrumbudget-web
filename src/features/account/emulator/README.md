# Emulator tests (`npm run test:emulator`)

Tests here run the real Firebase SDK (12.12.1) against the Firestore emulator with the deployed rules
(spert-landing-page `firestore.rules`). They are excluded from `npm test`.

## Start the emulator

In a folder of your own (not this repository), with the rules file copied in as `firestore.rules`:

```json
{ "firestore": { "rules": "firestore.rules" },
  "emulators": { "firestore": { "host": "127.0.0.1", "port": 10160, "websocketPort": 10161 },
                 "auth": { "host": "127.0.0.1", "port": 10165 },
                 "ui": { "enabled": false }, "hub": { "port": 10162 }, "logging": { "port": 10163 } } }
```

```bash
PATH=/opt/homebrew/opt/openjdk/bin:$PATH firebase emulators:start --only firestore,auth --project demo-acct26-msb-build -c firebase.json
```

Control before running: an unauthenticated REST read of a project answers 403; a write with `Authorization: Bearer owner`
answers 200. Then `npm run test:emulator`, and read its **exit code** (it fails on any failed test, any unhandled error
and zero rows). Stop the emulator by its pid (`lsof -nP -iTCP:10160 -sTCP:LISTEN`).

`MSB_EMU_PORT` overrides the Firestore port (`emu.ts`), `MSB_EMU_AUTH_PORT` the Auth port. The Auth emulator is
used by `fakes.emu.test.ts` only (E7, `src/test/FAKES.md`).
