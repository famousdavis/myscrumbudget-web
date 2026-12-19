// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

/** ACCOUNT-CONTRACT §6.2: both providers set `prompt: 'select_account'` (Google did not before v0.50.0). */
import { describe, it, expect, vi } from 'vitest';

const h = vi.hoisted(() => ({ params: [] as Array<{ provider: string; params: unknown }>, popups: 0 }));
vi.mock('firebase/auth', () => {
  class Provider {
    constructor(public id: string) {}
    setCustomParameters(params: unknown) { h.params.push({ provider: this.id, params }); }
  }
  return {
    GoogleAuthProvider: class extends Provider { constructor() { super('google.com'); } },
    OAuthProvider: Provider,
    signInWithPopup: async () => { h.popups++; },
    onAuthStateChanged: () => () => {},
  };
});
vi.mock('../config', () => ({ auth: {} }));

import { signInWithGoogle, signInWithMicrosoft } from '../auth';

describe('the sign-in providers', () => {
  it.each([['google.com', signInWithGoogle], ['microsoft.com', signInWithMicrosoft]] as const)('%s asks for the account chooser', async (id, signIn) => {
    h.params.length = 0;
    await signIn();
    expect(h.params).toEqual([{ provider: id, params: { prompt: 'select_account' } }]);
  });
});
