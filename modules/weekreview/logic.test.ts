import { describe, expect, it } from 'vitest';
import type { Project, Task } from '../../shared/types';
import { buildReview, DEFAULT_LIMITS, nextMonday, type Activity } from './logic';

const TODAY = '2026-12-29';
const OLD = '2026-12-01T10:00:00Z';
const task = (over: Partial<Task>): Task => ({ id: 't', version: 1, content: 'Taak', status: 'next', visibility: 'work', tags: [], metadata: {}, createdAt: OLD, updatedAt: OLD, ...over });
const project = (over: Partial<Project> = {}): Project => ({ id: 'p', version: 1, content: 'Project', status: 'active', visibility: 'work', tags: [], metadata: {}, updatedAt: OLD, ...over });
const activity: Activity = { lastDone: {}, done: { week: 0, previous: 0 } };
const run = (tasks: Task[], projects: Project[] = [], act: Activity | undefined = activity) => buildReview(tasks, projects, act, TODAY, DEFAULT_LIMITS);
const inP = { project_id: 'p' };

describe('projecten', () => {
  it('meldt een project zonder volgende actie; alleen ooit of inbox telt niet als actie', () => {
    const [item] = run([task({ status: 'someday', metadata: inP })], [project()]).projects;
    expect(item).toMatchObject({ noNext: true, idleDays: 28, open: 1 });
  });
  it('een wachtende taak of ingevulde radarstap geldt wel als volgende actie', () => {
    const fresh = { updatedAt: '2026-12-28T10:00:00Z' };
    expect(run([task({ status: 'waiting', metadata: inP })], [project(fresh)]).projects).toEqual([]);
    expect(run([], [project({ ...fresh, metadata: { volgende_stap: 'Bellen' } })]).projects).toEqual([]);
  });
  it('een recente afronding of een geplande taak betekent dat het project loopt', () => {
    const tasks = [task({ metadata: inP })];
    expect(run(tasks, [project()]).projects[0]).toMatchObject({ noNext: false, idleDays: 28 });
    expect(run(tasks, [project()], { ...activity, lastDone: { p: '2026-12-27' } }).projects).toEqual([]);
    expect(run([task({ status: 'scheduled', metadata: { ...inP, start_date: '2027-01-10' } })], [project()]).projects).toEqual([]);
  });
  it('zegt niets over stilliggen zonder activiteit van de server', () => {
    expect(buildReview([task({ metadata: inP })], [project()], undefined, TODAY, DEFAULT_LIMITS).projects).toEqual([]);
  });
  it('slaat afgeronde en net nagelopen projecten over, tot de volgende review', () => {
    expect(run([], [project({ status: 'done' }), project({ metadata: { reviewed_at: '2026-12-24' } })]).projects).toEqual([]);
    expect(run([], [project({ metadata: { reviewed_at: '2026-12-23' } })]).projects).toHaveLength(1);
  });
});

describe('wachten en inbox', () => {
  const waiting = (metadata: Task['metadata'], over: Partial<Task> = {}) => task({ status: 'waiting', metadata, ...over });
  it('gebruikt waiting_since, en anders de laatste wijziging', () => {
    const r = run([waiting({ waiting_since: '2026-12-19' }, { id: 'a', updatedAt: '2026-12-29T08:00:00Z' }), waiting({}, { id: 'b' })]);
    expect(r.waiting.map((i) => [i.task.id, i.days, i.exact])).toEqual([['b', 28, false], ['a', 10, true]]);
  });
  it('verbergt kort wachtend, nagelopen, gepland en net gedelegeerd', () => {
    const delegation = { target: 'auto', mode: 'prepare', status: 'queued', queued_at: '2026-12-28T10:00:00Z' } as const;
    expect(run([
      waiting({ waiting_since: '2026-12-25' }),
      waiting({ reviewed_at: '2026-12-28' }),
      waiting({ start_date: '2027-01-04' }),
      waiting({ delegation })
    ]).waiting).toEqual([]);
    expect(run([waiting({ delegation: { ...delegation, queued_at: OLD } })]).waiting).toHaveLength(1);
  });
  it('toont alleen oude inbox-taken', () => {
    const r = run([task({ id: 'oud', status: 'inbox' }), task({ id: 'nieuw', status: 'inbox', createdAt: '2026-12-20T10:00:00Z' })]);
    expect(r.inbox.map((i) => i.task.id)).toEqual(['oud']);
  });
});

it('volgende week is altijd de eerstvolgende maandag na vandaag', () => {
  expect(['2026-12-27', '2026-12-28', '2026-12-29'].map(nextMonday)).toEqual(['2026-12-28', '2027-01-04', '2027-01-04']);
});
