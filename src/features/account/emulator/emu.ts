// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

// Emulator helpers for the *.emu.test files. Synthetic data only.
import { initializeApp } from 'firebase/app';
import { initializeFirestore, memoryLocalCache, connectFirestoreEmulator, type Firestore } from 'firebase/firestore';
import http2 from 'node:http2';
import type { Project } from '@/types/domain';

export const EMU_PROJECT = 'demo-acct26-msb-build';
export const PORT = Number(process.env.MSB_EMU_PORT ?? 10160);

let n = 0;
/** A client signed in as `uid` (the emulator's mock token), with the app's own cache settings. */
export function client(uid: string): Firestore {
  const app = initializeApp({ projectId: EMU_PROJECT, apiKey: 'demo' }, `emu${++n}-${Date.now()}`);
  const db = initializeFirestore(app, { localCache: memoryLocalCache() });
  connectFirestoreEmulator(db, '127.0.0.1', PORT, { mockUserToken: { user_id: uid } });
  return db;
}

/** Admin write through the emulator's REST API (`Bearer owner` bypasses the rules): sets a project's members map. */
export async function adminSetMembers(projectId: string, members: Record<string, string>): Promise<number> {
  const url = `http://127.0.0.1:${PORT}/v1/projects/${EMU_PROJECT}/databases/(default)/documents/myscrumbudget_projects/${projectId}?updateMask.fieldPaths=members`;
  const fields: Record<string, { stringValue: string }> = {};
  for (const [k, v] of Object.entries(members)) fields[k] = { stringValue: v };
  const res = await fetch(url, {
    method: 'PATCH',
    headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' },
    body: JSON.stringify({ fields: { members: { mapValue: { fields } } } }),
  });
  return res.status;
}

export function fixture(id: string, name = 'Lantern Example'): Project {
  return {
    id, name, startDate: '2027-01-04', endDate: '2027-06-30', activeReforecastId: 'rf1',
    reforecasts: [{
      id: 'rf1', name: 'Baseline', createdAt: '2026-12-01T00:00:00.000Z', startDate: '2027-01-04', endDate: '2027-06-30',
      reforecastDate: '2026-12-01', allocations: [], assignments: [], productivityWindows: [], actualCost: 0, baselineBudget: 10000,
    }],
  } as Project;
}

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * A gRPC proxy in front of the emulator that can HOLD this client's write stream while every other call (the
 * listens `getDocFromServer` uses, a transaction's Commit) passes. So a create can stay queued in the real SDK, unacked,
 * while a server read reaches the emulator: the state the SPEC's B5 is about. The SDK under vitest talks gRPC over
 * HTTP/2 (measured: a plain HTTP/1.1 proxy sees `RST_STREAM … Protocol error` on `Write`).
 * `release()` sends what was held, in order.
 */
export interface WriteHold { port: number; hold(): void; release(): void; heldChunks(): number; close(): Promise<void> }

export async function writeHoldProxy(port: number, upstreamPort: number = PORT): Promise<WriteHold> {
  const upstream = http2.connect(`http://127.0.0.1:${upstreamPort}`);
  upstream.on('error', () => {});
  let holding = false;
  const queue: (() => void)[] = [];
  const server = http2.createServer();
  const sessions = new Set<http2.ServerHttp2Session>();
  server.on('session', (s) => { sessions.add(s); s.on('close', () => sessions.delete(s)); s.on('error', () => {}); });
  server.on('stream', (down, headers) => {
    const path = String(headers[':path']);
    const isWrite = path.endsWith('/Write');
    const fwd: http2.OutgoingHttpHeaders = {};
    for (const [k, v] of Object.entries(headers)) {
      if (!k.startsWith(':') || k === ':method' || k === ':path') fwd[k] = v;
    }
    const up = upstream.request(fwd);
    let trailers: http2.IncomingHttpHeaders = {};
    let endedWithHeaders = false;
    up.on('response', (h, flags) => {
      endedWithHeaders = (flags & http2.constants.NGHTTP2_FLAG_END_STREAM) !== 0;
      if (down.destroyed) return;
      if (endedWithHeaders) down.respond(h, { endStream: true });
      else down.respond(h, { waitForTrailers: true });
    });
    up.on('trailers', (t) => { trailers = t; });
    down.on('wantTrailers', () => { down.sendTrailers(trailers); });
    up.on('data', (b: Buffer) => { if (!down.destroyed) down.write(b); });
    up.on('end', () => { if (!endedWithHeaders && !down.destroyed) down.end(); });
    up.on('error', () => down.destroy());
    down.on('error', () => up.destroy());
    down.on('close', () => { if (!up.destroyed) up.close(); });
    const send = (f: () => void) => { if (isWrite && (holding || queue.length > 0)) queue.push(f); else f(); };
    down.on('data', (b: Buffer) => send(() => { if (!up.destroyed) up.write(b); }));
    down.on('end', () => send(() => { if (!up.destroyed) up.end(); }));
  });
  await new Promise<void>((r) => server.listen(port, '127.0.0.1', () => r()));
  return {
    port,
    hold: () => { holding = true; },
    release: () => { holding = false; for (const f of queue.splice(0)) f(); },
    heldChunks: () => queue.length,
    close: async () => {
      for (const s of sessions) s.destroy();
      await new Promise<void>((r) => server.close(() => r()));
      upstream.destroy();
    },
  };
}

/** A client like `client()`, through another port (the write-hold proxy). */
export function clientVia(uid: string, port: number): Firestore {
  const app = initializeApp({ projectId: EMU_PROJECT, apiKey: 'demo' }, `emu${++n}-${Date.now()}`);
  const db = initializeFirestore(app, { localCache: memoryLocalCache() });
  connectFirestoreEmulator(db, '127.0.0.1', port, { mockUserToken: { user_id: uid } });
  return db;
}

/** Admin read of a project document (bypasses the rules): its fields, or null when it does not exist. */
export async function adminGetProject(projectId: string): Promise<Record<string, unknown> | null> {
  const url = `http://127.0.0.1:${PORT}/v1/projects/${EMU_PROJECT}/databases/(default)/documents/myscrumbudget_projects/${projectId}`;
  const res = await fetch(url, { headers: { Authorization: 'Bearer owner' } });
  if (res.status === 404) return null;
  return (await res.json()).fields as Record<string, unknown>;
}

/** Admin list of the project ids whose `owner` is `uid` (every page of the collection). */
export async function adminProjectsOwnedBy(uid: string): Promise<string[]> {
  const out: string[] = [];
  let token = '';
  for (;;) {
    const url = `http://127.0.0.1:${PORT}/v1/projects/${EMU_PROJECT}/databases/(default)/documents/myscrumbudget_projects?pageSize=300${token ? `&pageToken=${token}` : ''}`;
    const body = await (await fetch(url, { headers: { Authorization: 'Bearer owner' } })).json() as {
      documents?: { name: string; fields?: { owner?: { stringValue?: string } } }[]; nextPageToken?: string;
    };
    for (const d of body.documents ?? []) if (d.fields?.owner?.stringValue === uid) out.push(d.name.split('/').pop()!);
    if (!body.nextPageToken) break;
    token = body.nextPageToken;
  }
  return out;
}
