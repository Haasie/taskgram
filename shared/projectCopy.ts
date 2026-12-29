import { addDays, daysBetween } from './dates.js';
import { checklist, deadline, projectId, sortOrder, startDate } from './taskFields.js';
import type { Task, TaskMetadata } from './types.js';

export const MAX_COPY_TASKS = 200;

export type TaskCopy = Pick<Task, 'content' | 'tags' | 'visibility' | 'status'> & { metadata: TaskMetadata };

/** Taken die meegaan: open en desgewenst afgeronde, en van een herhaalreeks alleen de laatste. */
export function copySource(tasks: Task[], project: string, includeDone: boolean): Task[] {
  return tasks
    .filter((t) => projectId(t) === project && t.status !== 'archived')
    .filter((t) => t.status !== 'done' || (includeDone && !t.metadata.recurrence_next_id))
    .sort((a, b) => sortOrder(a) - sortOrder(b));
}

/** Verse kopieën: alle datums schuiven even ver op, zodat de vroegste op `start` valt. Voortgang en delegatie gaan niet mee. */
export function copyTasks(source: Task[], start: string, today: string): TaskCopy[] {
  const dates = source.flatMap((t) => [startDate(t), deadline(t)]).filter((d): d is string => d !== null);
  const first = dates.sort()[0];
  const delta = first ? daysBetween(first, start) : 0;
  const shift = (d: string | null) => (d ? addDays(d, delta) : null);

  return source.map((t, i) => {
    const start_date = shift(startDate(t));
    const { recurrence, context, evening, priority, reminder_time } = t.metadata;
    const steps = checklist(t);
    const metadata: TaskMetadata = { sort_order: i + 1 };
    if (start_date) metadata.start_date = start_date;
    const due = shift(deadline(t));
    if (due) metadata.due_date = due;
    if (context) metadata.context = context;
    if (evening) metadata.evening = true;
    if (priority) metadata.priority = priority;
    if (reminder_time) metadata.reminder_time = reminder_time;
    if (steps.length) metadata.checklist = steps.map((s) => ({ ...s, done: false }));
    if (recurrence) metadata.recurrence = recurrence.until ? { ...recurrence, until: shift(recurrence.until) } : recurrence;
    return {
      content: t.content,
      tags: t.tags,
      visibility: t.visibility,
      status: t.status === 'someday' ? 'someday' : start_date && start_date > today ? 'scheduled' : 'next',
      metadata
    };
  });
}
