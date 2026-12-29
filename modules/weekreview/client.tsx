import '../_design';
import './weekreview.css';
import { useQuery } from '@tanstack/react-query';
import { useMemo, useState, type FormEvent, type ReactNode } from 'react';
import type { Task } from '../../shared/types';
import { DelegationPanel } from '../../src/components/DelegationPanel';
import { projectTitle, useUi } from '../../src/components/UiContext';
import { ApiError, request, type TaskPatch } from '../../src/lib/api';
import { createTask, queryClient, updateProject, updateTask, useProjects, useTasks } from '../../src/lib/queries';
import { useSyncStatus } from '../../src/lib/sync';
import { splitContent } from '../../src/lib/task';
import { showToast } from '../../src/lib/toast';
import { whenPatch, type WhenChoice } from '../../src/lib/when';
import type { ModuleViewProps } from '../types';
import { useT } from './i18n';
import { buildReview, dayOf, limitsFrom, nextMonday, type Activity, type ProjectItem, type TaskItem } from './logic';

type T = ReturnType<typeof useT>;

const useActivity = (today: string) =>
  useQuery({
    queryKey: ['module', 'weekreview', 'activity', today],
    queryFn: async () => {
      try {
        return await request<Activity>('GET', '/modules/weekreview/activity');
      } catch (err) {
        // Elders uitgezet: de schakelaars opnieuw ophalen zodat de route verdwijnt.
        if (err instanceof ApiError && err.code === 'MODULE_DISABLED') void queryClient.invalidateQueries({ queryKey: ['modules'] });
        throw err;
      }
    }
  });

/** Wijzigt een taak en biedt aan om precies die velden terug te zetten. */
function change(task: Task, patch: TaskPatch, message: string, undoLabel: string) {
  const before: Record<string, unknown> = {};
  for (const key of Object.keys(patch.metadata ?? {})) before[key] = task.metadata[key] ?? null;
  // Weer op Wachten zetten mag de teller niet op nul zetten.
  if (task.status === 'waiting') before.waiting_since = task.metadata.waiting_since ?? dayOf(task.updatedAt);
  void updateTask(task, patch);
  showToast(message, {
    label: undoLabel,
    run: () => {
      const current = queryClient.getQueryData<Task[]>(['tasks'])?.find((t) => t.id === task.id);
      if (current) void updateTask(current, { ...(patch.status ? { status: task.status } : {}), metadata: before });
    }
  });
}

export default function WeekreviewView({ today, settings }: ModuleViewProps) {
  const t = useT();
  const ui = useUi();
  const tasks = useTasks();
  const projects = useProjects();
  const activity = useActivity(today);
  const review = useMemo(
    // ui.projects: alleen projecten die ook in het menu staan, niet elke project-entiteit in Postgram.
    () => buildReview(tasks.data ?? [], ui.projects, activity.data, today, limitsFrom(settings)),
    [tasks.data, ui.projects, activity.data, today, settings]
  );
  const total = review.projects.length + review.waiting.length + review.inbox.length;
  const loaded = tasks.data !== undefined && projects.data !== undefined;
  const failed = !loaded && (tasks.isError || projects.isError);
  // Offline blijft de aanvraag gepauzeerd staan; dan verder zonder de afgeronde taken.
  const settled = loaded && (!activity.isPending || activity.fetchStatus === 'paused');

  return (
    <div className="ld wr">
      <div className="ld-wrap">
        <header className="ld-head">
          <div>
            <h1 className="ld-h1">{t('title')}</h1>
            <p className="ld-sub">{t('lede')}</p>
          </div>
        </header>
        {failed ? (
          <div className="ld-empty ld-error" role="alert">{t('loadFailed')}</div>
        ) : !settled ? (
          <div className="ld-empty">{t('loading')}</div>
        ) : (
          <main className="ld-main">
            <div className="ld-tiles">
              <div className="ld-tile">
                <span className="ld-label">{t('toReview')}</span>
                <b>{total}</b>
              </div>
              {activity.data && (
                <div className="ld-tile">
                  <span className="ld-label">{t('doneWeek')}</span>
                  <b>{activity.data.done.week}</b>
                  <span className="ld-meta">{t('donePrevious', { n: activity.data.done.previous })}</span>
                </div>
              )}
            </div>
            {!activity.data && <p className="ld-meta" role="status">{t('activityFailed')}</p>}
            {total === 0 && activity.data ? (
              <div className="ld-empty" role="status">{t('allClear')}</div>
            ) : (
              <>
                <Section title={t('projectsH')} n={review.projects.length} none={t('noneProjects')}>
                  {review.projects.map((i) => <ProjectRow key={i.project.id} item={i} today={today} t={t} />)}
                </Section>
                <Section title={t('waitingH')} n={review.waiting.length} none={t('noneWaiting')}>
                  {review.waiting.map((i) => <TaskRow key={i.task.id} item={i} kind="waiting" today={today} t={t} />)}
                </Section>
                <Section title={t('inboxH')} n={review.inbox.length} none={t('noneInbox')}>
                  {review.inbox.map((i) => <TaskRow key={i.task.id} item={i} kind="inbox" today={today} t={t} />)}
                </Section>
              </>
            )}
          </main>
        )}
      </div>
    </div>
  );
}

function Section({ title, n, none, children }: { title: string; n: number; none: string; children: ReactNode }) {
  return (
    <section className="ld-section" aria-label={title}>
      <div className="ld-sh">
        <h2>{title}</h2>
        <span className="ld-data">{n}</span>
      </div>
      {n ? <ul className="ld-list">{children}</ul> : <p className="ld-meta">{none}</p>}
    </section>
  );
}

function ProjectRow({ item, today, t }: { item: ProjectItem; today: string; t: T }) {
  const { online } = useSyncStatus();
  const [next, setNext] = useState('');
  const { project } = item;
  const title = projectTitle(project);
  const reasons = [item.noNext && t('noNext'), item.idleDays !== null && t('idle', { n: item.idleDays }), t('open', { n: item.open })].filter(Boolean);

  const add = (e: FormEvent) => {
    e.preventDefault();
    const content = next.trim();
    if (!content) return;
    createTask({ content, status: 'next', visibility: project.visibility, metadata: { project_id: project.id } });
    setNext('');
    showToast(t('added'));
  };
  const finish = () => {
    if (item.open > 0 && !window.confirm(t('finishConfirm', { n: item.open }))) return;
    void updateProject(project.id, { status: 'done' }).then((saved) => {
      if (saved) showToast(t('finished'), { label: t('undo'), run: () => void updateProject(project.id, { status: 'active' }) });
    });
  };
  const keep = () =>
    void updateProject(project.id, { metadata: { reviewed_at: today } }).then((saved) => {
      if (saved) showToast(t('kept'));
    });

  return (
    <li className="ld-item wr-item">
      <div>
        <a className="ld-title" href={`#/project/${project.id}`}>{title}</a>
        <div className="ld-meta">{reasons.join(' · ')}</div>
      </div>
      <form className="wr-next" onSubmit={add}>
        <input value={next} onChange={(e) => setNext(e.target.value)} maxLength={500} placeholder={t('nextPlaceholder')} aria-label={t('nextLabel', { title })} />
        <button type="submit" className="ld-btn ld-sm" disabled={!next.trim()}>{t('add')}</button>
      </form>
      <div className="ld-acts ld-start">
        <button type="button" className="ld-btn ld-sec ld-sm" disabled={!online} title={online ? undefined : t('offline')} onClick={keep}>{t('keep')}</button>
        <button type="button" className="ld-btn ld-sec ld-sm" disabled={!online} title={online ? undefined : t('offline')} onClick={finish}>{t('finishProject')}</button>
      </div>
    </li>
  );
}

function TaskRow({ item, kind, today, t }: { item: TaskItem; kind: 'waiting' | 'inbox'; today: string; t: T }) {
  const ui = useUi();
  const [delegating, setDelegating] = useState(false);
  const { task, days } = item;
  const pid = task.metadata.project_id;
  const project = pid ? ui.projectsById.get(pid) : undefined;
  const age = t(kind === 'inbox' ? 'inboxDays' : item.exact ? 'waitsDays' : 'unchangedDays', { n: days });
  const move = (choice: WhenChoice, label: string) => change(task, whenPatch(choice, today), t('moved', { to: label }), t('undo'));

  return (
    <li className="ld-item wr-item">
      <div>
        <button type="button" className="ld-title" onClick={() => ui.openTask(task)}>{splitContent(task.content).title}</button>
        <div className="ld-meta">{[age, project && projectTitle(project), task.metadata.context].filter(Boolean).join(' · ')}</div>
      </div>
      <div className="ld-acts ld-start">
        {kind === 'waiting' && (
          <button type="button" className="ld-btn ld-sm" onClick={() => change(task, { metadata: { reviewed_at: today } }, t('kept'), t('undo'))}>{t('keepWaiting')}</button>
        )}
        <button type="button" className="ld-btn ld-sec ld-sm" onClick={() => move({ kind: 'today' }, t('today'))}>{t('today')}</button>
        <button type="button" className="ld-btn ld-sec ld-sm" onClick={() => move({ kind: 'date', date: nextMonday(today) }, t('nextWeek'))}>{t('nextWeek')}</button>
        <button type="button" className="ld-btn ld-sec ld-sm" onClick={() => move({ kind: 'someday' }, t('someday'))}>{t('someday')}</button>
        <button type="button" className="ld-btn ld-sec ld-sm" aria-expanded={delegating} onClick={() => setDelegating((v) => !v)}>{t('delegate')}</button>
        <button type="button" className="ld-btn ld-sec ld-sm" onClick={() => ui.complete(task)}>{t('complete')}</button>
      </div>
      {delegating && <DelegationPanel task={task} onClose={() => setDelegating(false)} />}
    </li>
  );
}
