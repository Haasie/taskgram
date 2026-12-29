import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { createFilterRoutes, createFilterStore } from './filters.js';

describe('filters op de server', () => {
  it('bewaart, wijzigt en verwijdert per filter, en overleeft een herstart', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'tg-filters-'));
    const api = createFilterRoutes(createFilterStore(dir));
    const put = (id: string, body: unknown) => api.request(`/${id}`, { method: 'PUT', body: JSON.stringify(body) });
    await put('a', { name: 'A', query: 'prio=4' });
    await put('b', { name: 'B', query: '' });
    await put('a', { name: 'A', query: 'prio=5' });
    await api.request('/b', { method: 'DELETE' });
    expect(createFilterStore(dir).list()).toEqual([{ id: 'a', name: 'A', query: 'prio=5' }]);
  });

  it('overschrijft een beschadigd bestand niet', () => {
    const dir = mkdtempSync(join(tmpdir(), 'tg-filters-'));
    writeFileSync(join(dir, 'filters.json'), '{kapot');
    expect(() => createFilterStore(dir).put({ id: 'a', name: 'A', query: '' })).toThrow();
    expect(readFileSync(join(dir, 'filters.json'), 'utf-8')).toBe('{kapot');
  });
});
