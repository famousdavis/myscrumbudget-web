# The test fakes, checked against firebase 12.12.1 (E7)

<!-- Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved. Licensed under the GNU General Public License v3.0. -->

A fake that answers differently from the SDK makes the tests that rely on it prove something else. Each claim below is
asked of the fake **and** of the real SDK on the emulator, with the deployed rules, in
`src/features/account/emulator/fakes.emu.test.ts` (`npm run test:emulator`; the Firestore emulator on 10160 and the
Auth emulator on 10165, README). Measured 2026-12-18.

| # | Claim | The fake | firebase 12.12.1 on the emulator | Same? |
|---|---|---|---|---|
| 1 | A `get` of a missing project is refused | `fakeFirestore`: `permission-denied` | `permission-denied` (the rules dereference `resource.data`) | yes |
| 2 | A transaction whose document another client changed after its read runs again | `fakeFirestore`: 2 attempts (`beforeCommit`); both writes kept | 2 attempts; both writes kept | yes |
| 3 | A project write can be held | `fakeFirestore` `holdProjectWrites`: never answered, **for ever** | offline: unanswered, nothing on the server; **sent on reconnect** | see below |
| 4 | `terminate()`: a read in flight is rejected; a write handed over on an open stream lands | the ending tests' fakes; `replaceFirestore.test`, `firestoreRepo.binding.test` (a terminated instance refuses) | the read rejects `aborted`; the write lands (B15) | yes |
| 5 | Offline, a server read fails `unavailable` | `fakeFirestore` `readTrip` throwing `unavailable` | `unavailable` | yes |
| 5b | Offline, `getDocs` answers from the cache | `fakeFirestore` has **no cache**: `getDocs` fails `unavailable` too | answers the last-read rows, `fromCache: true` | **no** |
| 6 | `signOut` notifies before it resolves | every page test's `signOut` (keepWork's shape): calls the listener with `null`, then resolves | `null`, then the promise resolves | yes |
| 7 | Sign-in reports the person before it resolves | the page tests report the person through the listener first | the person, then the promise resolves | yes, with a limit |

**The differences, and what they bound:**
- **3.** The fake's hold never ends: it stands for a page that closed with the write unsent (keepWork [B]), not for an
  offline page that comes back. A test that needs the write to land later uses the SDK on the emulator
  (`move.emu.test.ts` B5's write-hold proxy) or the ending tests' own deferred writes.
- **5b.** The app's account reads that a person sees are server reads (SPEC §5.2), which fail the same way in both. Only
  `saveProject`'s settings read stays `getDoc` (§5.2), which the SDK can answer from its cache once the document has been
  read (not measured here), and which the fake always fails offline. So a test using `readTrip` for "offline" proves the
  unreachable branch, not a queued save.
- **7.** `signInWithPopup` cannot run outside a browser. The check uses `signInAnonymously`, which in `@firebase/auth`
  12.12.1 goes through the same `_updateCurrentUser` (notify, then resolve).

**Not claimed by any fake here:** that the emulator cuts off a listener when a document its rules read changes. It does
not (E7), so a test that needs that refusal forces it itself (`useCloudSync`'s and the hooks' `permission-denied` cases).
