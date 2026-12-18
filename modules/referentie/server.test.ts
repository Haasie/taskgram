import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../../server/app.js';
import type { Config } from '../../server/config.js';
import type { PostgramClient, RawEntity } from '../../server/postgram.js';
import { createModuleStore } from '../../server/modules/store.js';
import { MODULES } from '../../server/modules/discover.js';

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

const doc = (over: Partial<RawEntity>): RawEntity => ({
  id: '11111111-1111-4111-8111-111111111111',
  type: 'document',
  content: '# Git-spiekbriefje\n\n`git switch -c x`',
  visibility: 'work',
  status: null,
  version: 1,
  tags: ['vastpinnen', 'git'],
  metadata: {},
  created_at: '',
  updated_at: '2026-12-01T10:00:00Z',
  ...over
});

function setup() {
  const listEntities = vi.fn(async () => [doc({ id: 'b', content: 'Zonder kop' }), doc({ id: 'a', metadata: { order: 1 } })]);
  const moduleStore = createModuleStore(mkdtempSync(join(tmpdir(), 'tg-referentie-')), MODULES);
  const app = createApp(config, { listEntities } as unknown as PostgramClient, { moduleStore });
  const call = (method: string, path: string, body?: unknown) =>
    app.request(`/api/modules${path}`, { method, headers, ...(body !== undefined ? { body: JSON.stringify(body) } : {}) });
  return { call, listEntities };
}

describe('referentie: vastgepinde documenten', () => {
  it('staat standaard uit en vraagt dan niets aan Postgram', async () => {
    const { call, listEntities } = setup();
    expect((await (await call('GET', '')).json()).modules.referentie).toBe(false);
    const res = await call('GET', '/referentie/docs');
    expect(res.status).toBe(404);
    expect((await res.json()).error.code).toBe('MODULE_DISABLED');
    expect(listEntities).not.toHaveBeenCalled();
  });

  it('haalt documenten met de pin-tag op, gesorteerd en met titel uit de inhoud', async () => {
    const { call, listEntities } = setup();
    await call('PUT', '/referentie', { enabled: true });
    const body = await (await call('GET', '/referentie/docs')).json();
    expect(listEntities).toHaveBeenCalledWith('document', ['vastpinnen']);
    expect(body.tag).toBe('vastpinnen');
    expect(body.items.map((d: { id: string }) => d.id)).toEqual(['a', 'b']);
    expect(body.items[0]).toMatchObject({ title: 'Git-spiekbriefje', body: '`git switch -c x`', tags: ['git'], order: 1, visibility: 'work' });
  });

  it('volgt een andere tag uit de instellingen', async () => {
    const { call, listEntities } = setup();
    await call('PUT', '/referentie', { enabled: true });
    await call('PUT', '/referentie/settings', { values: { tag: ' naslag ' } });
    expect((await (await call('GET', '/referentie/docs')).json()).tag).toBe('naslag');
    expect(listEntities).toHaveBeenCalledWith('document', ['naslag']);
  });
});
