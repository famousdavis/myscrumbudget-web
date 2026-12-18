// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

/**
 * The boot phase at module evaluation (the SPEC's §4.1: "at module evaluation on the client, before any store is read").
 *
 * Imported FIRST by every client provider the root layout renders (`AuthProvider`, `MigrationGuard`,
 * `RepositoryProvider`). Whichever of them the bundle evaluates first runs the boot; the others find it done. All three
 * are evaluated before React renders anything, and no store is read at module scope anywhere, so the boot precedes
 * every read. ⚠️ Do not remove one of these imports because another provider "already has it": the evaluation order of
 * client references from a server layout is the bundler's, not ours.
 */
import { bootOnce } from './boot';

bootOnce();
