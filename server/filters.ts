import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Hono } from 'hono';
import { z } from 'zod';
import type { SavedFilter } from '../shared/types.js';
import type { AuthEnv } from './auth.js';

const MAX_FILTERS = 100;
const idSchema = z.string().regex(/^[\w-]{1,64}$/);
const bodySchema = z.object({ name: z.string().trim().min(1).max(80), query: z.string().max(2000) }).strict();
const fileSchema = z.array(bodySchema.extend({ id: idSchema }));

export type FilterStore = ReturnType<typeof createFilterStore>;

/** Opgeslagen filters in DATA_DIR/filters.json, zodat elk apparaat dezelfde heeft. */
export function createFilterStore(dir: string) {
  mkdirSync(dir, { recursive: true });
  const path = join(dir, 'filters.json');

  // Een onleesbaar bestand is een fout, geen lege lijst: anders overschrijft de volgende wijziging alles.
  const list = (): SavedFilter[] => (existsSync(path) ? fileSchema.parse(JSON.parse(readFileSync(path, 'utf-8'))) : []);
  const save = (items: SavedFilter[]) => {
    const tmp = `${path}.tmp.${randomUUID()}`;
    writeFileSync(tmp, JSON.stringify(items, null, 2), 'utf-8');
    renameSync(tmp, path);
  };

  return {
    list,
    /** Toevoegen of bijwerken; false = de lijst is vol. */
    put(filter: SavedFilter): boolean {
      const items = list();
      const exists = items.some((f) => f.id === filter.id);
      if (!exists && items.length >= MAX_FILTERS) return false;
      save(exists ? items.map((f) => (f.id === filter.id ? filter : f)) : [...items, filter]);
      return true;
    },
    remove(id: string) {
      const items = list();
      if (items.some((f) => f.id === id)) save(items.filter((f) => f.id !== id));
    }
  };
}

export function createFilterRoutes(store: FilterStore) {
  const api = new Hono<AuthEnv>();
  api.get('/', (c) => c.json({ items: store.list() }));
  api.put('/:id', async (c) => {
    const id = idSchema.parse(c.req.param('id'));
    const body = bodySchema.parse(await c.req.json());
    if (!store.put({ id, ...body })) return c.json({ error: { code: 'LIMIT', message: `At most ${MAX_FILTERS} filters` } }, 409);
    return c.json({ ok: true });
  });
  api.delete('/:id', (c) => {
    store.remove(idSchema.parse(c.req.param('id')));
    return c.json({ ok: true });
  });
  return api;
}
