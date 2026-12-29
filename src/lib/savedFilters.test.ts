import { describe, expect, it } from 'vitest';
import type { SavedFilter } from '../../shared/types';
import { ApiError } from './api';
import { createSavedFilters } from './savedFilters';

const f = (id: string, name = id, query = 'prio=4'): SavedFilter => ({ id, name, query });

function server(initial: SavedFilter[] = []) {
  const state = { items: initial, online: true, reject: false };
  const guard = () => {
    if (!state.online) throw new TypeError('offline');
  };
  return {
    state,
    remote: {
      list: async () => (guard(), [...state.items]),
      put: async (x: SavedFilter) => {
        guard();
        if (state.reject) throw new ApiError(409, 'LIMIT', 'vol');
        state.items = [...state.items.filter((i) => i.id !== x.id), x];
      },
      remove: async (id: string) => {
        guard();
        state.items = state.items.filter((i) => i.id !== id);
      }
    }
  };
}
function device(s: ReturnType<typeof server>, local: SavedFilter[] = []) {
  const map = new Map([['taskgram-saved-filters', JSON.stringify(local)]]);
  const storage = { getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => void map.set(k, v) };
  return { filters: createSavedFilters(s.remote, () => storage), reopen: () => createSavedFilters(s.remote, () => storage) };
}

describe('opgeslagen filters', () => {
  it('brengt bestaande lokale filters één keer naar de server, zonder dubbele', async () => {
    const s = server([f('x', 'Belangrijk')]);
    const { filters, reopen } = device(s, [f('a', 'Belangrijk'), f('b')]);
    await filters.sync();
    expect(filters.load().map((i) => i.id)).toEqual(['x', 'b']);
    // Elders verwijderd: komt niet terug vanaf dit apparaat.
    s.state.items = [];
    const again = reopen();
    await again.sync();
    expect(again.load()).toEqual([]);
  });

  it('bewaart offline wijzigingen, ook na herladen, en laat filters van een ander apparaat staan', async () => {
    const s = server([f('a'), f('b')]);
    const { filters, reopen } = device(s);
    await filters.sync();
    s.state.online = false;
    filters.remove('a');
    const added = filters.save('Nieuw', 'due=week');
    filters.update(added.id, 'due=today');
    await filters.sync();
    expect(filters.load().map((i) => i.name)).toEqual(['b', 'Nieuw']);
    s.state.items = [...s.state.items, f('c')];
    s.state.online = true;
    const again = reopen();
    await again.sync();
    expect(again.load().map((i) => i.name)).toEqual(['b', 'c', 'Nieuw']);
    expect(s.state.items.at(-1)?.query).toBe('due=today');
  });

  it('een geweigerd filter blokkeert de wachtrij niet', async () => {
    const s = server();
    const { filters } = device(s);
    await filters.sync();
    s.state.reject = true;
    filters.save('Te veel', '');
    await filters.sync();
    await filters.sync();
    expect(filters.load()).toEqual([]);
  });
});
