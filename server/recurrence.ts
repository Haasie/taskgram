import { z } from 'zod';
import { addDays, todayInZone } from '../shared/dates.js';
import { completionDayInZone } from '../shared/digest.js';
import { nextTaskDates } from '../shared/recurrence.js';
import { toTask } from './mappers.js';
import type { PostgramClient, RawEntity } from './postgram.js';

const until = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional();
export const recurrenceSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('daily'), interval: z.number().int().min(1).max(365), until }).strict(),
  z
    .object({
      type: z.literal('weekly'),
      interval: z.number().int().min(1).max(52),
      weekdays: z
        .array(z.number().int().min(0).max(6))
        .min(1)
        .max(7)
        .transform((w) => [...new Set(w)].sort((a, b) => a - b)),
      until
    })
    .strict(),
  z.object({ type: z.literal('monthly'), interval: z.number().int().min(1).max(12), day: z.number().int().min(1).max(31), until }).strict(),
  z
    .object({
      type: z.literal('monthly_weekday'),
      interval: z.number().int().min(1).max(12),
      nth: z.union([z.literal(-1), z.number().int().min(1).max(4)]),
      weekday: z.number().int().min(0).max(6),
      until
    })
    .strict(),
  z
    .object({ type: z.literal('yearly'), interval: z.number().int().min(1).max(10), month: z.number().int().min(1).max(12), day: z.number().int().min(1).max(31), until })
    .strict(),
  z.object({ type: z.literal('after_completion'), every: z.number().int().min(1).max(365), unit: z.enum(['day', 'week']), until }).strict()
]);

/**
 * Maakt de volgende keer van een afgeronde herhalende taak en legt de verwijzing vast op de afgeronde.
 * null = geen (geldige) herhaling, of de einddatum is bereikt.
 */
export async function createSuccessor(pg: PostgramClient, source: RawEntity, doneVersion: number, completedOn: string): Promise<{ done: RawEntity; next: RawEntity } | null> {
  const rule = recurrenceSchema.safeParse(source.metadata?.recurrence);
  if (!rule.success) return null;
  const dates = nextTaskDates(toTask(source), completedOn);
  if (!dates) return null;

  const meta = source.metadata ?? {};
  const projectId = (meta.project_id as string | null | undefined) ?? null;
  const next = await pg.createTask({
    content: source.content ?? '',
    status: dates.start_date && dates.start_date > completedOn ? 'scheduled' : 'next',
    tags: source.tags ?? [],
    visibility: source.visibility ?? 'personal',
    metadata: {
      start_date: dates.start_date,
      due_date: dates.due_date,
      recurrence_parent_id: source.id,
      recurrence: rule.data,
      reminder_time: meta.reminder_time ?? null,
      context: meta.context ?? null,
      evening: meta.evening ?? null,
      priority: meta.priority ?? null,
      favorite: meta.favorite ?? null,
      project_id: projectId,
      checklist: Array.isArray(meta.checklist) ? meta.checklist.map((item: Record<string, unknown>) => ({ ...item, done: false })) : null
    }
  });
  if (projectId) await pg.createEdge(next.id, projectId, 'part_of');
  const done = await pg.updateTask(source.id, { version: doneVersion, metadata: { recurrence_next_id: next.id } });
  return { done, next };
}

const GRACE_MS = 2 * 60_000;
const LOOKBACK_DAYS = 7;
const ALL_STATUSES = ['inbox', 'next', 'active', 'waiting', 'scheduled', 'someday', 'done', 'archived'];

/**
 * Agents en scripts ronden taken rechtstreeks in Postgram af, buiten deze server om. Deze controle maakt
 * dan alsnog de volgende keer aan. Alleen recent afgerond, zodat een oude reeks niet ineens herleeft.
 */
export async function repairRecurrences(pg: PostgramClient, timeZone: string, now = new Date()): Promise<number> {
  const since = addDays(todayInZone(now, timeZone), -LOOKBACK_DAYS);
  const missing = (raw: RawEntity) =>
    raw.status === 'done' && !raw.metadata?.recurrence_next_id && recurrenceSchema.safeParse(raw.metadata?.recurrence).success;
  const candidates = (await pg.listTasks('done')).filter((raw) => {
    const day = completionDayInZone(toTask(raw), timeZone);
    // Net afgerond: de gewone route is misschien nog bezig.
    return missing(raw) && day !== null && day >= since && !(now.getTime() - Date.parse(raw.updated_at) < GRACE_MS);
  });
  if (candidates.length === 0) return 0;

  // Een eerdere poging kan de opvolger al hebben gemaakt zonder de verwijzing vast te leggen.
  const known = new Map<string, string>();
  for (const raw of (await Promise.all(ALL_STATUSES.map((s) => pg.listTasks(s)))).flat()) {
    const parent = raw.metadata?.recurrence_parent_id;
    if (typeof parent === 'string') known.set(parent, raw.id);
  }

  let created = 0;
  for (const { id } of candidates) {
    try {
      // De lijst kan uit een cache komen; beslis op de actuele stand.
      const cur = await pg.getEntity(id);
      if (!missing(cur)) continue;
      const existing = known.get(id);
      if (existing) {
        await pg.updateTask(id, { version: cur.version, metadata: { recurrence_next_id: existing } });
      } else if (await createSuccessor(pg, cur, cur.version, completionDayInZone(toTask(cur), timeZone) ?? todayInZone(now, timeZone))) {
        created += 1;
      }
    } catch (err) {
      console.error('[recurrence] Repair failed:', err instanceof Error ? err.message : err);
    }
  }
  return created;
}
