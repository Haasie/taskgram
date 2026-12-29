import { expect, it } from 'vitest';
import { copySource, copyTasks } from './projectCopy.js';
import type { Task } from './types.js';

const task = (id: string, status: Task['status'], metadata: Task['metadata'] = {}): Task => ({
  id, version: 3, content: id, status, visibility: 'work', tags: ['x'], metadata: { project_id: 'p', ...metadata }, createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z'
});

it('kiest de taken van het project, en van een herhaalreeks alleen de laatste', () => {
  const tasks = [
    task('open', 'next', { sort_order: 2 }), task('klaar', 'done', { sort_order: 1 }), task('oud', 'done', { recurrence_next_id: 'open' }),
    task('weg', 'archived'), task('ander', 'next', { project_id: 'q' })
  ];
  expect(copySource(tasks, 'p', true).map((t) => t.id)).toEqual(['klaar', 'open']);
  expect(copySource(tasks, 'p', false).map((t) => t.id)).toEqual(['open']);
});

it('schuift datums even ver op en begint schoon', () => {
  const [a, b, c] = copyTasks(
    [
      task('a', 'done', { due_date: '2026-03-01', completed_at: 'x', percent_done: 50, checklist: [{ id: '1', text: 's', done: true }], delegation: { target: 'auto', mode: 'execute', status: 'done' } }),
      task('b', 'waiting', { start_date: '2026-03-08', waiting_since: '2026-03-01', recurrence: { type: 'daily', interval: 1, until: '2026-03-10' } }),
      task('c', 'someday')
    ],
    '2027-01-04',
    '2027-01-04'
  );
  expect(a).toEqual({ content: 'a', tags: ['x'], visibility: 'work', status: 'next', metadata: { sort_order: 1, due_date: '2027-01-04', checklist: [{ id: '1', text: 's', done: false }] } });
  expect(b).toMatchObject({ status: 'scheduled', metadata: { start_date: '2027-01-11', recurrence: { until: '2027-01-13' } } });
  expect(b!.metadata).not.toHaveProperty('waiting_since');
  expect(c).toMatchObject({ status: 'someday', metadata: { sort_order: 3 } });
});
