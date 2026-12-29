import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../../server/app.js';
import type { Config } from '../../server/config.js';
import { MODULES } from '../../server/modules/discover.js';
import { createModuleStore } from '../../server/modules/store.js';
import type { PostgramClient } from '../../server/postgram.js';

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
const done = (completed_at: string, project_id?: string) => ({
  id: 'd', type: 'task', content: 'x', visibility: 'work', status: 'done', version: 1, tags: [], metadata: { completed_at, project_id }, created_at: '', updated_at: ''
});

afterEach(() => vi.useRealTimers());

describe('weekreview: activiteit', () => {
  it('staat standaard uit; aan telt hij afgeronde taken per 7 lokale dagen en de laatste per project', async () => {
    vi.useFakeTimers({ now: new Date('2026-12-29T12:00:00Z'), toFake: ['Date'] });
    const listTasks = vi.fn(async () => [
      done('2026-12-22T23:30:00Z', 'p'), // lokaal al 23 december: valt nog in de week
      done('2026-12-22T12:00:00Z', 'p'),
      done('2026-12-16T12:00:00Z'),
      done('2026-12-15T12:00:00Z', 'q'),
      done('onbekend', 'q')
    ]);
    const moduleStore = createModuleStore(mkdtempSync(join(tmpdir(), 'tg-weekreview-')), MODULES);
    const app = createApp(config, { listTasks } as unknown as PostgramClient, { moduleStore });
    const get = () => app.request('/api/modules/weekreview/activity', { headers });

    expect((await get()).status).toBe(404);
    expect(listTasks).not.toHaveBeenCalled();
    await app.request('/api/modules/weekreview', { method: 'PUT', headers, body: JSON.stringify({ enabled: true }) });
    expect(await (await get()).json()).toEqual({ lastDone: { p: '2026-12-23', q: '2026-12-15' }, done: { week: 1, previous: 2 } });
  });
});
