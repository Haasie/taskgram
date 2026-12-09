import { Hono } from 'hono';
import { z } from 'zod';
import type { AuthEnv } from '../../server/auth.js';
import type { ModuleContext } from '../../server/modules/routes.js';
import type { RawEntity } from '../../server/postgram.js';
import { todayInZone } from '../../shared/dates.js';
import { createClassifier, modelOf, type Classifier } from './classifier.js';
import { captureOf, isPending, NOTE_TAG, planFor, readSettings, weekdayOf } from './logic.js';

type RunResult = { processed: number; routed: number; notes: number; check: number; failed: number };
type State = { classifier?: Classifier | null; running?: Promise<RunResult> | null; last?: RunResult & { at: string } };

const RECENT_DAYS = 7;
// Geen 'archived' of 'done': die lijsten zijn groot. Notities komen als memory terug (zie /recent).
const OPEN = ['inbox', 'next', 'scheduled', 'active', 'waiting'] as const;

function classifierOf(ctx: ModuleContext): Classifier | null {
  const state = ctx.state as State;
  if (state.classifier === undefined) {
    state.classifier = createClassifier(ctx.env);
    console.log(state.classifier ? `[capture] AI aan (model ${modelOf(ctx.env)})` : '[capture] AI uit: geen MISTRAL_API_KEY');
  }
  return state.classifier;
}

/** Eén verwerkingsronde. Nooit twee tegelijk: een lopende ronde wordt hergebruikt. */
export function runOnce(ctx: ModuleContext, now: () => Date = () => new Date()): Promise<RunResult> {
  const state = ctx.state as State;
  if (state.running) return state.running;
  state.running = (async () => {
    const out: RunResult = { processed: 0, routed: 0, notes: 0, check: 0, failed: 0 };
    const s = readSettings(ctx.settings());
    const classifier = classifierOf(ctx);
    const pending = (await ctx.pg.listTasks('inbox'))
      .filter((e) => isPending(e, s.tag))
      .sort((a, b) => a.created_at.localeCompare(b.created_at))
      .slice(0, s.maxPerRun);
    for (const e of pending) {
      const raw = (e.content ?? '').trim();
      const today = todayInZone(now(), ctx.timeZone);
      const result = classifier ? await classifier(raw, today, weekdayOf(today)) : null;
      const c = result && !('error' in result) ? result : null;
      const reason = result && 'error' in result ? 'AI mislukt' : undefined;
      const plan = planFor(c, raw, today, now().toISOString(), s, reason);
      try {
        if (plan.action === 'note') {
          const note = await ctx.pg.createEntity(plan.memory);
          await ctx.pg.updateTask(e.id, {
            version: e.version,
            ...plan.patch,
            metadata: { capture: { ...plan.patch.metadata.capture, note_id: note.id } }
          });
          out.notes += 1;
        } else {
          await ctx.pg.updateTask(e.id, { version: e.version, ...plan.patch });
          if (plan.action === 'keep') out.check += 1;
          else out.routed += 1;
        }
        out.processed += 1;
      } catch {
        // Versieconflict of storing: de capture blijft onverwerkt en komt de volgende ronde terug.
        out.failed += 1;
      }
    }
    state.last = { ...out, at: now().toISOString() };
    return out;
  })().finally(() => {
    state.running = null;
  });
  return state.running;
}

function slim(e: RawEntity) {
  const c = captureOf(e);
  return {
    id: e.id,
    version: e.version,
    title: (e.content ?? '').split('\n')[0] ?? '',
    raw: c?.raw ?? (e.content ?? ''),
    kind: c?.kind ?? null,
    check: c?.check ?? !c,
    pending: !c,
    status: e.status,
    visibility: e.visibility,
    date: (e.metadata?.start_date as string | undefined) ?? (e.metadata?.due_date as string | undefined) ?? null,
    time: (e.metadata?.reminder_time as string | undefined) ?? null,
    noteId: c?.note_id ?? null,
    at: c?.processed_at ?? e.created_at
  };
}

const undoBody = z.object({ version: z.number().int() }).strict();

export function routes(ctx: ModuleContext) {
  const api = new Hono<AuthEnv>();

  /** Captures van de laatste week, nieuwste eerst, met wat de module ermee deed. */
  api.get('/recent', async (c) => {
    const s = readSettings(ctx.settings());
    const since = new Date(Date.now() - RECENT_DAYS * 86_400_000).toISOString();
    const [lists, notes] = await Promise.all([
      Promise.all(OPEN.map((st) => ctx.pg.listTasks(st))),
      ctx.pg.listEntities('memory', [s.tag, NOTE_TAG])
    ]);
    const tasks = lists
      .flat()
      .filter((e) => e.tags.includes(s.tag) && (captureOf(e)?.processed_at ?? e.created_at) >= since)
      .map(slim);
    const noteItems = notes
      .map((e) => ({ e, at: typeof e.metadata?.captured_at === 'string' ? e.metadata.captured_at : e.created_at }))
      .filter((n) => n.at >= since)
      .map(({ e, at }) => ({
        id: e.id,
        version: e.version,
        title: (e.content ?? '').split('\n')[0] ?? '',
        raw: e.content ?? '',
        kind: 'note' as const,
        check: false,
        pending: false,
        status: 'note',
        visibility: e.visibility,
        date: null,
        time: null,
        noteId: e.id,
        at
      }));
    const items = [...tasks, ...noteItems].sort((a, b) => b.at.localeCompare(a.at));
    const state = ctx.state as State;
    return c.json({ ai: classifierOf(ctx) !== null, tag: s.tag, last: state.last ?? null, items });
  });

  /** Nu verwerken in plaats van op de volgende ronde wachten. */
  api.post('/run', async (c) => c.json(await runOnce(ctx)));

  /**
   * Terug naar de inbox: de AI zat ernaast. Datum, herinnering en status gaan eraf; de capture blijft
   * gemarkeerd als verwerkt, zodat hij niet opnieuw geclassificeerd wordt. Een notitie blijft bestaan.
   */
  api.post('/:id/inbox', async (c) => {
    const id = z.string().uuid().parse(c.req.param('id'));
    const body = undoBody.parse(await c.req.json());
    const e = await ctx.pg.getEntity(id);
    const s = readSettings(ctx.settings());
    const cap = captureOf(e);
    if (e.type !== 'task' || !e.tags.includes(s.tag) || !cap) {
      return c.json({ error: { code: 'NOT_FOUND', message: 'Not a processed capture' } }, 404);
    }
    const saved = await ctx.pg.updateTask(id, {
      version: body.version,
      content: cap.raw,
      status: 'inbox',
      metadata: { start_date: null, due_date: null, reminder_time: null, agenda: null, capture: { ...cap, check: true, reason: 'handmatig' } }
    });
    return c.json({ item: slim(saved) });
  });

  return api;
}

/** Elke paar minuten nieuwe captures verwerken, alleen als de module aan staat. */
export function start(ctx: ModuleContext) {
  const minutes = Number(ctx.env.CAPTURE_INTERVAL_MINUTES ?? 2);
  if (!(minutes > 0)) return;
  const tick = () => {
    if (!ctx.isEnabled()) return;
    runOnce(ctx).catch((err) => console.error('[capture] ronde mislukt:', err instanceof Error ? err.message : err));
  };
  setTimeout(tick, 15_000);
  setInterval(tick, minutes * 60_000);
}
