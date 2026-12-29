import { addDays, daysBetween, normalizeDate, parseISODate, toISODate } from '../../shared/dates.js';
import { delegation, isOpen, projectId, startDate } from '../../shared/taskFields.js';
import type { Project, Task } from '../../shared/types.js';

export type Limits = { projectDays: number; waitingDays: number; inboxDays: number };
export const DEFAULT_LIMITS: Limits = { projectDays: 14, waitingDays: 7, inboxDays: 14 };

/** Wat de server uit de afgeronde taken haalt: laatste afronding per project, en aantallen per 7 dagen. */
export type Activity = { lastDone: Record<string, string>; done: { week: number; previous: number } };

export type TaskItem = { task: Task; days: number; /** false = geschat uit de laatste wijziging. */ exact: boolean };
export type ProjectItem = { project: Project; noNext: boolean; /** Dagen zonder beweging, of null als dat niet speelt. */ idleDays: number | null; open: number };
export type Review = { projects: ProjectItem[]; waiting: TaskItem[]; inbox: TaskItem[] };

/** "Klopt nog" verbergt een punt tot de volgende review; zes dagen, zodat een dag eerder reviewen ook werkt. */
export const KEEP_DAYS = 6;

export function limitsFrom(settings: Record<string, unknown>): Limits {
  const num = (key: keyof Limits) => (typeof settings[key] === 'number' ? (settings[key] as number) : DEFAULT_LIMITS[key]);
  return { projectDays: num('projectDays'), waitingDays: num('waitingDays'), inboxDays: num('inboxDays') };
}

/** Lokale kalenderdag van een tijdstempel, of null. */
export function dayOf(stamp: string | undefined): string | null {
  if (!stamp) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(stamp)) return stamp;
  const ms = Date.parse(stamp);
  return Number.isNaN(ms) ? null : toISODate(new Date(ms));
}

export function nextMonday(today: string): string {
  return addDays(today, (8 - parseISODate(today).getDay()) % 7 || 7);
}

const reviewed = (metadata: Record<string, unknown>, today: string) => {
  const day = normalizeDate(metadata.reviewed_at);
  return day !== null && daysBetween(day, today) < KEEP_DAYS;
};

/** Een agent is er net mee bezig: niets te beslissen. Blijft hij te lang hangen, dan telt de taak weer mee. */
function withAgent(t: Task, today: string, days: number): boolean {
  const d = delegation(t);
  if (!d || (d.status !== 'queued' && d.status !== 'running')) return false;
  const since = dayOf(d.updated_at ?? d.started_at ?? d.queued_at ?? undefined);
  return since !== null && daysBetween(since, today) < days;
}

/** `activity` ontbreekt zolang de server niet antwoordde: dan geen uitspraak over stilliggen. */
export function buildReview(tasks: Task[], projects: Project[], activity: Activity | undefined, today: string, limits: Limits): Review {
  const open = tasks.filter(isOpen);
  const byProject = new Map<string, Task[]>();
  for (const t of open) {
    const pid = projectId(t);
    if (pid) byProject.set(pid, [...(byProject.get(pid) ?? []), t]);
  }
  const longest = (a: TaskItem, b: TaskItem) => b.days - a.days;

  const waiting = open
    .filter((t) => t.status === 'waiting' && !reviewed(t.metadata, today) && !withAgent(t, today, limits.waitingDays))
    // Een startdatum in de toekomst is al een afspraak om er op terug te komen.
    .filter((t) => (startDate(t) ?? '') <= today)
    .map((task): TaskItem => {
      const since = normalizeDate(task.metadata.waiting_since);
      return { task, days: daysBetween(since ?? dayOf(task.updatedAt) ?? today, today), exact: since !== null };
    })
    .filter((i) => i.days >= limits.waitingDays)
    .sort(longest);

  const inbox = open
    .filter((t) => t.status === 'inbox' && !withAgent(t, today, limits.inboxDays))
    .map((task): TaskItem => ({ task, days: daysBetween(dayOf(task.createdAt) ?? today, today), exact: true }))
    .filter((i) => i.days >= limits.inboxDays)
    .sort(longest);

  const stalled = projects
    .filter((p) => p.status !== 'done' && p.status !== 'archived' && !reviewed(p.metadata, today))
    .map((project): ProjectItem => {
      const own = byProject.get(project.id) ?? [];
      // Een ingevulde "volgende stap" op de radarkaart telt ook als volgende actie.
      const step = project.metadata.volgende_stap;
      const noNext = !own.some((t) => t.status !== 'inbox' && t.status !== 'someday') && !(typeof step === 'string' && step.trim());
      const planned = own.some((t) => (startDate(t) ?? '') > today);
      const moves = [project.updatedAt, activity?.lastDone[project.id], ...own.map((t) => t.updatedAt)].map(dayOf).filter((d): d is string => d !== null);
      const last = moves.sort().at(-1);
      const idle = activity && last && !planned ? daysBetween(last, today) : 0;
      return { project, noNext, idleDays: idle >= limits.projectDays ? idle : null, open: own.length };
    })
    .filter((i) => i.noNext || i.idleDays !== null)
    .sort((a, b) => (b.idleDays ?? 0) - (a.idleDays ?? 0));

  return { projects: stalled, waiting, inbox };
}
