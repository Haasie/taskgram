import type { SavedFilter } from '../../shared/types.js';
import { api, ApiError } from './api';

/**
 * Opgeslagen filters staan op de server; localStorage is de kopie voor offline. Wijzigingen gaan eerst in een
 * wachtrij per filter, zodat ze ook zonder verbinding blijven staan en twee apparaten elkaars filters niet wissen.
 */
type Op = { op: 'put'; filter: SavedFilter } | { op: 'delete'; id: string };
type Remote = { list: () => Promise<SavedFilter[]>; put: (f: SavedFilter) => Promise<unknown>; remove: (id: string) => Promise<unknown> };
type Storage = Pick<globalThis.Storage, 'getItem' | 'setItem'>;

const FILTERS = 'taskgram-saved-filters';
/** Ontbreekt zolang dit apparaat zijn eigen filters nog niet naar de server heeft gebracht. */
const QUEUE = 'taskgram-saved-filters-queue';

const isFilter = (f: unknown): f is SavedFilter => {
  const o = f as SavedFilter | null;
  return typeof o?.id === 'string' && typeof o.name === 'string' && typeof o.query === 'string';
};
const opId = (o: Op) => (o.op === 'put' ? o.filter.id : o.id);
const same = (a: SavedFilter) => (b: SavedFilter) => a.name === b.name && a.query === b.query;

export function applyOps(items: SavedFilter[], ops: Op[]): SavedFilter[] {
  return ops.reduce((list, o) => {
    if (o.op === 'delete') return list.filter((f) => f.id !== o.id);
    return list.some((f) => f.id === o.filter.id) ? list.map((f) => (f.id === o.filter.id ? o.filter : f)) : [...list, o.filter];
  }, items);
}

export function createSavedFilters(remote: Remote, storage: () => Storage) {
  const listeners = new Set<() => void>();
  const read = (key: string): unknown => {
    try {
      return JSON.parse(storage().getItem(key) ?? 'null');
    } catch {
      return null;
    }
  };
  const write = (key: string, value: unknown) => {
    try {
      storage().setItem(key, JSON.stringify(value));
    } catch {
      // Geen opslag (privévenster): alleen in het geheugen.
    }
  };
  let items: SavedFilter[] | null = null;
  let queue: Op[] | null | undefined;
  let running: Promise<void> | null = null;

  const load = () => {
    if (!items) {
      const raw = read(FILTERS);
      items = Array.isArray(raw) ? raw.filter(isFilter) : [];
    }
    return items;
  };
  const ops = (): Op[] | null => {
    if (queue === undefined) {
      const raw = read(QUEUE);
      queue = Array.isArray(raw) ? (raw as Op[]) : null;
    }
    return queue;
  };
  const setQueue = (next: Op[]) => write(QUEUE, (queue = next));
  const setItems = (next: SavedFilter[]) => {
    if (JSON.stringify(next) === JSON.stringify(load())) return;
    items = next;
    write(FILTERS, next);
    for (const fn of listeners) fn();
  };

  async function run() {
    if (ops() === null) {
      const known = await remote.list();
      setQueue(load().filter((f) => !known.some((k) => k.id === f.id || same(f)(k))).map((filter) => ({ op: 'put', filter })));
    }
    for (let next = ops()![0]; next; next = ops()![0]) {
      const current = next;
      try {
        await (current.op === 'put' ? remote.put(current.filter) : remote.remove(current.id));
      } catch (err) {
        // Geweigerd (ongeldig of vol) wordt later niet beter; al het andere proberen we opnieuw.
        if (!(err instanceof ApiError && (err.status === 400 || err.status === 409))) throw err;
      }
      setQueue(ops()!.filter((o) => o !== current));
    }
    const fresh = await remote.list();
    setItems(applyOps(fresh, ops()!));
  }

  /** Wachtrij wegwerken en de stand van de server ophalen; faalt stil (offline). */
  const sync = (): Promise<void> => {
    running ??= run()
      .catch(() => {})
      .finally(() => (running = null));
    return running;
  };

  const change = (op: Op) => {
    setItems(applyOps(load(), [op]));
    // Vóór de eerste sync staat het in de lokale lijst, en die gaat dan in zijn geheel mee.
    const pending = ops();
    if (pending) setQueue([...pending.filter((o) => opId(o) !== opId(op)), op]);
    void sync().then(() => (ops()?.length ? sync() : undefined));
  };

  return {
    load,
    sync,
    subscribe: (fn: () => void) => (listeners.add(fn), () => void listeners.delete(fn)),
    save(name: string, query: string): SavedFilter {
      const filter = { id: crypto.randomUUID(), name: name.slice(0, 80), query };
      change({ op: 'put', filter });
      return filter;
    },
    update(id: string, query: string) {
      const filter = load().find((f) => f.id === id);
      if (filter) change({ op: 'put', filter: { ...filter, query } });
    },
    remove: (id: string) => change({ op: 'delete', id })
  };
}

export const savedFilters = createSavedFilters({ list: api.filters, put: api.putFilter, remove: api.deleteFilter }, () => window.localStorage);
