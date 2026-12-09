import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../../server/app.js';
import type { Config } from '../../server/config.js';
import { createModuleRuntime } from '../../server/modules/routes.js';
import { createModuleStore } from '../../server/modules/store.js';
import { MODULES } from '../../server/modules/discover.js';
import { UpstreamError, type PostgramClient, type RawEntity } from '../../server/postgram.js';
import { createClassifier, normalize, type Classification, type Classifier } from './classifier.js';
import { planFor, readSettings, weekdayOf } from './logic.js';
import { runOnce } from './server.js';

const TODAY = '2026-12-09'; // woensdag
const NOW = new Date('2026-12-09T21:00:00Z');
const S = readSettings({});
const id = (i: number) => `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`;

const cls = (over: Partial<Classification>): Classification => ({
  kind: 'task',
  title: 'Frits bellen over Cbb',
  date: null,
  time: null,
  deadline: false,
  area: 'work',
  confidence: 0.9,
  ...over
});

describe('classifier: normalize', () => {
  it('maakt van rommel null en begrenst datums', () => {
    expect(normalize({ kind: 'todo', title: 'x' }, TODAY)).toBeNull();
    expect(normalize({ kind: 'task', title: '   ' }, TODAY)).toBeNull();
    const n = normalize({ kind: 'reminder', title: 'bel de tandarts.', date: '2030-01-01', time: '25:00', deadline: 'false', confidence: 7 }, TODAY)!;
    expect(n).toMatchObject({ title: 'Bel de tandarts', date: null, time: null, deadline: false, area: 'personal', confidence: 1 });
    expect(normalize({ kind: 'task', title: 'a', date: '2026-12-12', deadline: true, area: 'work' }, TODAY)).toMatchObject({ date: '2026-12-12', deadline: true, area: 'work' });
  });

  it('weekdag klopt voor de prompt', () => {
    expect(weekdayOf(TODAY)).toBe('woensdag');
  });
});

describe('classifier: Mistral-aanroep', () => {
  it('zonder sleutel geen classifier', () => {
    expect(createClassifier({})).toBeNull();
  });

  it('stuurt alleen de tekst en leest JSON', async () => {
    const fetchImpl = vi.fn(async (_url: unknown, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body));
      expect(body.model).toBe('ministral-8b-latest');
      expect(body.messages[1].content).toBe('morgen Frits bellen');
      expect(body.messages[0].content).toContain('woensdag 2026-12-09');
      return new Response(JSON.stringify({ choices: [{ message: { content: '{"kind":"task","title":"Frits bellen","date":"2026-12-10","area":"work","confidence":0.8}' } }] }));
    });
    const c = createClassifier({ MISTRAL_API_KEY: 'k' }, fetchImpl as unknown as typeof fetch)!;
    expect(await c('morgen Frits bellen', TODAY, 'woensdag')).toMatchObject({ kind: 'task', date: '2026-12-10', area: 'work' });
  });

  it('een fout geeft een korte reden, geen tekst', async () => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});
    const c = createClassifier({ MISTRAL_API_KEY: 'k' }, (async () => new Response('nee', { status: 429 })) as unknown as typeof fetch)!;
    expect(await c('geheim', TODAY, 'woensdag')).toEqual({ error: 'HTTP 429' });
    expect(err.mock.calls.flat().join(' ')).not.toContain('geheim');
    err.mockRestore();
  });
});

describe('planFor', () => {
  const now = NOW.toISOString();

  it('zonder AI of bij twijfel: blijft in de inbox, gemarkeerd', () => {
    expect(planFor(null, 'iets', TODAY, now, S)).toMatchObject({ action: 'keep', patch: { metadata: { capture: { check: true, reason: 'geen AI' } } } });
    expect(planFor(cls({ confidence: 0.3 }), 'iets', TODAY, now, S)).toMatchObject({ action: 'keep', patch: { metadata: { capture: { check: true, kind: 'task' } } } });
  });

  it('taak zonder datum → next, met de letterlijke tekst eronder', () => {
    const p = planFor(cls({}), 'ik moet frits bellen over cbb', TODAY, now, S);
    expect(p).toMatchObject({ action: 'task', patch: { status: 'next', visibility: 'work', content: 'Frits bellen over Cbb\n\n🎙 ik moet frits bellen over cbb' } });
  });

  it('datum in de toekomst → scheduled; deadline → due_date', () => {
    expect(planFor(cls({ date: '2026-12-11' }), 'x', TODAY, now, S)).toMatchObject({ patch: { status: 'scheduled', metadata: { start_date: '2026-12-11' } } });
    const d = planFor(cls({ date: '2026-12-11', deadline: true }), 'x', TODAY, now, S);
    expect(d).toMatchObject({ patch: { status: 'next', metadata: { due_date: '2026-12-11' } } });
  });

  it('herinnering met alleen een tijd: vandaag, met push', () => {
    const p = planFor(cls({ kind: 'reminder', time: '15:00', area: 'personal' }), 'x', TODAY, now, S);
    expect(p).toMatchObject({ action: 'task', patch: { status: 'next', metadata: { start_date: TODAY, reminder_time: '15:00' } } });
  });

  it('afspraak krijgt agenda-markering; een taak met tijd geen push', () => {
    expect(planFor(cls({ kind: 'event', date: '2026-12-14', time: '10:00' }), 'x', TODAY, now, S)).toMatchObject({
      patch: { status: 'scheduled', metadata: { reminder_time: '10:00', agenda: { date: '2026-12-14', time: '10:00' } } }
    });
    const t = planFor(cls({ date: '2026-12-14', time: '10:00' }), 'x', TODAY, now, S);
    expect(t.action === 'task' && 'reminder_time' in t.patch.metadata).toBe(false);
  });

  it('notitie → memory en de taak gearchiveerd', () => {
    const p = planFor(cls({ kind: 'note', title: 'Idee: tabletop met OT-scenario', area: 'work' }), 'idee tabletop met ot scenario', TODAY, now, S);
    expect(p).toMatchObject({ action: 'note', memory: { type: 'memory', visibility: 'work', tags: ['capture', 'notitie'] }, patch: { status: 'archived' } });
  });
});

/** Postgram in het geheugen, met versiecontrole zoals de echte. */
function fakePg(seed: RawEntity[]) {
  const store = new Map(seed.map((e) => [e.id, structuredClone(e)]));
  let next = 500;
  const patch = (eid: string, body: any) => {
    const e = store.get(eid);
    if (!e) throw new UpstreamError(404, 'NOT_FOUND', 'not found');
    if (body.version !== undefined && body.version !== e.version) throw new UpstreamError(409, 'CONFLICT', 'conflict');
    if (body.content !== undefined) e.content = body.content;
    if (body.status !== undefined) e.status = body.status;
    if (body.visibility !== undefined) e.visibility = body.visibility;
    if (body.metadata) e.metadata = { ...(e.metadata ?? {}), ...body.metadata };
    e.version += 1;
    return structuredClone(e);
  };
  const pg = {
    listTasks: vi.fn(async (status: string) => [...store.values()].filter((e) => e.type === 'task' && e.status === status).map((e) => structuredClone(e))),
    listEntities: vi.fn(async (type: string, tags: string[]) =>
      [...store.values()].filter((e) => e.type === type && tags.every((t) => e.tags.includes(t))).map((e) => structuredClone(e))
    ),
    getEntity: vi.fn(async (eid: string) => structuredClone(store.get(eid)!)),
    createEntity: vi.fn(async (body: any) => {
      const e = { id: id(next++), status: null, version: 1, created_at: NOW.toISOString(), updated_at: '', ...body } as RawEntity;
      store.set(e.id, e);
      return structuredClone(e);
    }),
    updateTask: vi.fn(async (eid: string, body: any) => patch(eid, body))
  };
  return { pg: pg as unknown as PostgramClient, store, spies: pg };
}

const inbox = (i: number, content: string, tags = ['capture', 'spraak'], extra: Partial<RawEntity> = {}): RawEntity => ({
  id: id(i),
  type: 'task',
  content,
  status: 'inbox',
  visibility: 'personal',
  version: 1,
  tags,
  metadata: { source: 'shortcut-capture' },
  created_at: `2026-12-09T20:0${i}:00Z`,
  updated_at: '',
  ...extra
});

function setup(seed: RawEntity[], classifier: Classifier | null) {
  const { pg, store, spies } = fakePg(seed);
  const moduleStore = createModuleStore(mkdtempSync(join(tmpdir(), 'tg-capture-')), MODULES);
  const runtime = createModuleRuntime({ pg, store: moduleStore, env: {} });
  const ctx = runtime.contexts.get('capture')!;
  ctx.state.classifier = classifier;
  return { ctx, store, spies, moduleStore, runtime, pg };
}

describe('verwerkingsronde', () => {
  const fake: Classifier = async (text) =>
    text.includes('idee')
      ? cls({ kind: 'note', title: 'Idee voor de tabletop' })
      : text.includes('misschien')
        ? cls({ confidence: 0.2 })
        : cls({ kind: 'reminder', title: 'Tandarts bellen', date: '2026-12-10', time: '09:00', area: 'personal' });

  it('sorteert alleen onverwerkte inbox-captures en raakt de rest niet', async () => {
    const other = inbox(4, 'gewone inbox-taak', []);
    const { ctx, store } = setup(
      [inbox(1, 'herinner me morgen om negen de tandarts te bellen'), inbox(2, 'idee voor de tabletop'), inbox(3, 'misschien iets'), other],
      fake
    );
    const r = await runOnce(ctx, () => NOW);
    expect(r).toEqual({ processed: 3, routed: 1, notes: 1, check: 1, failed: 0 });

    expect(store.get(id(1))).toMatchObject({ status: 'scheduled', metadata: { start_date: '2026-12-10', reminder_time: '09:00', source: 'shortcut-capture' } });
    expect(store.get(id(2))).toMatchObject({ status: 'archived' });
    const note = [...store.values()].find((e) => e.type === 'memory')!;
    expect(note).toMatchObject({ tags: ['capture', 'notitie'], content: expect.stringContaining('Idee voor de tabletop') });
    expect((store.get(id(2))!.metadata as any).capture.note_id).toBe(note.id);
    expect(store.get(id(3))).toMatchObject({ status: 'inbox', metadata: { capture: { check: true, reason: 'onzeker' } } });
    expect(store.get(id(4))).toEqual(other);

    // Tweede ronde: niets meer te doen.
    expect(await runOnce(ctx, () => NOW)).toMatchObject({ processed: 0 });
  });

  it('zonder AI: markeren om zelf te bekijken, niet blijven proberen', async () => {
    const { ctx, store } = setup([inbox(1, 'iets')], null);
    expect(await runOnce(ctx, () => NOW)).toMatchObject({ processed: 1, check: 1 });
    expect(store.get(id(1))).toMatchObject({ status: 'inbox', metadata: { capture: { check: true, reason: 'geen AI' } } });
  });

  it('een versieconflict laat de capture onverwerkt voor de volgende ronde', async () => {
    const { ctx, spies, store } = setup([inbox(1, 'iets')], fake);
    spies.updateTask.mockRejectedValueOnce(new UpstreamError(409, 'CONFLICT', 'conflict'));
    expect(await runOnce(ctx, () => NOW)).toMatchObject({ failed: 1, processed: 0 });
    expect(store.get(id(1))!.metadata).not.toHaveProperty('capture');
  });
});

describe('API', () => {
  const SECRET = 'x'.repeat(40);
  const config: Config = {
    pgmApiUrl: 'https://postgram.example',
    pgmApiKey: 'k',
    auth: { mode: 'proxy', userHeader: 'x-cosmos-user', secretHeader: 'x-proxy-secret', secret: SECRET, allowedUsers: new Set(['alice']), loginPath: '/api/login' },
    port: 0,
    staticDir: './does-not-exist',
    appTimezone: 'Europe/Amsterdam'
  };
  const headers = { 'x-proxy-secret': SECRET, 'x-cosmos-user': 'alice', 'x-requested-with': 'taskgram', 'content-type': 'application/json' };

  it('staat standaard uit; aan: recent, run en terug naar inbox', async () => {
    const { pg, moduleStore, runtime, store, ctx } = setup([inbox(1, 'morgen om negen tandarts bellen', ['capture'], { created_at: new Date().toISOString() })], async () =>
      cls({ kind: 'reminder', title: 'Tandarts bellen', date: '2026-12-10', time: '09:00' })
    );
    const app = createApp(config, pg, { moduleStore, moduleRuntime: runtime });
    const call = (method: string, path: string, body?: unknown) =>
      app.request(`/api/modules/capture${path}`, { method, headers, ...(body !== undefined ? { body: JSON.stringify(body) } : {}) });

    expect((await call('GET', '/recent')).status).toBe(404);
    moduleStore.setEnabled('capture', true);

    const before = await (await call('GET', '/recent')).json();
    expect(before.items[0]).toMatchObject({ pending: true });

    expect(await (await call('POST', '/run')).json()).toMatchObject({ routed: 1 });
    const after = await (await call('GET', '/recent')).json();
    expect(after.items[0]).toMatchObject({ kind: 'reminder', title: 'Tandarts bellen', time: '09:00', pending: false, check: false });
    expect(after.last).toMatchObject({ routed: 1 });

    const v = store.get(id(1))!.version;
    const res = await call('POST', `/${id(1)}/inbox`, { version: v });
    expect(res.status).toBe(200);
    expect(store.get(id(1))).toMatchObject({
      status: 'inbox',
      content: 'morgen om negen tandarts bellen',
      metadata: { start_date: null, reminder_time: null, capture: { check: true, reason: 'handmatig' } }
    });
    // Teruggezet = verwerkt: de volgende ronde laat hem staan.
    expect(await runOnce(ctx)).toMatchObject({ processed: 0 });
  });
});
