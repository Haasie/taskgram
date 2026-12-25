import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { Bell, Bot, Check, Flag, ListChecks, Pin, Moon, Repeat, StickyNote, Star } from 'lucide-react';
import { memo, useRef, useState, type PointerEvent } from 'react';
import type { Task } from '../../shared/types.js';
import { addDays, formatDeadline, formatShort } from '../../shared/dates.js';
import { reopenTask } from '../lib/queries';
import { checklist, deadline, delegation, isEvening, isFavorite, percentDone, priority, projectId, startDate } from '../../shared/taskFields.js';
import { delegationStatusClass, delegationStatusLabel } from './DelegationPanel';
import { PRIORITY_TEXT, PRIORITY_TINT, priorityLabel } from './Priority';
import { splitContent } from '../lib/task';
import { TaskEditor } from './TaskEditor';
import { projectTitle, useUi } from './UiContext';
import { t, useLang } from '../i18n/index.js';

type Props = { task: Task; showProject?: boolean; showWhen?: boolean; sortable?: boolean };

const SWIPE_TRIGGER = 72;
const tomorrow = (today: string) => addDays(today, 1);

export const TaskRow = memo(function TaskRow({ task, showProject = false, showWhen = false, sortable = true }: Props) {
  useLang();
  const ui = useUi();
  const expanded = ui.expandedId === task.id;
  const selected = ui.selectedId === task.id;
  // Op de telefoon klapt een taak niet open in de lijst; hij opent als sheet (zie App).
  const inline = expanded && ui.isDesktop;
  const [checking, setChecking] = useState(false);
  const [dx, setDx] = useState(0);
  const swipe = useRef<{ x: number; y: number; active: boolean } | null>(null);

  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: task.id,
    disabled: !sortable || inline,
    data: { task }
  });

  const { title, notes } = splitContent(task.content);
  const items = checklist(task);
  const due = deadline(task);
  const start = startDate(task);
  const project = projectId(task) ? ui.projectsById.get(projectId(task)!) : undefined;
  const done = task.status === 'done' || checking;
  const prio = priority(task);
  const overdue = !!due && due < ui.today;

  const toggle = () => {
    if (task.status === 'done') {
      void reopenTask(task.id);
      return;
    }
    if (checking) {
      setChecking(false);
      return;
    }
    setChecking(true);
    // Things laat een afgevinkte taak nog even staan voordat hij verdwijnt.
    setTimeout(() => setChecking((still) => (still && ui.complete(task), false)), 900);
  };

  const onPointerDown = (e: PointerEvent) => {
    if (e.pointerType !== 'touch' || inline) return;
    swipe.current = { x: e.clientX, y: e.clientY, active: false };
  };
  const onPointerMove = (e: PointerEvent) => {
    const s = swipe.current;
    if (!s) return;
    const mx = e.clientX - s.x;
    const my = e.clientY - s.y;
    if (!s.active && Math.abs(mx) > 12 && Math.abs(mx) > Math.abs(my) * 1.5) s.active = true;
    if (s.active) setDx(Math.max(-140, Math.min(140, mx)));
  };
  const onPointerUp = () => {
    if (swipe.current?.active) {
      if (dx > SWIPE_TRIGGER) ui.openPicker({ task, mode: 'when' });
      else if (dx < -SWIPE_TRIGGER) toggle();
    }
    swipe.current = null;
    setDx(0);
  };

  // Eén rustige regel onder de titel: alleen wat ertoe doet, en kleur alleen samen met een woord.
  const meta: React.ReactNode[] = [];
  const deleg = delegation(task);
  if (deleg)
    meta.push(
      <span key="deleg" className={`inline-flex items-center gap-1 font-medium ${delegationStatusClass(deleg)}`}>
        <Bot size={11} /> {delegationStatusLabel(deleg)}
      </span>
    );
  if (showWhen && start && start > ui.today) meta.push(<span key="start">{formatShort(start, ui.today)}</span>);
  if (task.status === 'waiting' && !deleg) meta.push(<span key="waiting" className="text-violet-500">{t('task.waitingBadge')}</span>);
  if (showProject && project) meta.push(<span key="project" className="max-w-[14rem] truncate">{projectTitle(project)}</span>);
  if (due)
    meta.push(
      <span key="due" className={`inline-flex items-center gap-1 ${due <= ui.today ? 'font-medium text-rose-500' : due <= tomorrow(ui.today) ? 'text-amber-600 dark:text-amber-500' : ''}`}>
        <Flag size={11} /> {due < ui.today ? formatDeadline(due, ui.today) : formatShort(due, ui.today)}
      </span>
    );
  if (prio >= 3) meta.push(<span key="prio" className={`font-medium ${PRIORITY_TEXT[prio]}`}>{priorityLabel(prio)}</span>);
  if (task.metadata.reminder_time)
    meta.push(
      <span key="rem" className="inline-flex items-center gap-1">
        <Bell size={11} /> {task.metadata.reminder_time}
      </span>
    );
  if (task.metadata.recurrence) meta.push(<Repeat key="rec" size={12} aria-label={t('when.repeating')} />);
  if (items.length > 0)
    meta.push(
      <span key="cl" className="inline-flex items-center gap-1">
        <ListChecks size={12} /> {items.filter((i) => i.done).length}/{items.length}
      </span>
    );
  if (percentDone(task) > 0) meta.push(<span key="pct">{percentDone(task)}%</span>);

  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={`relative list-none ${isDragging ? 'z-10 opacity-60' : ''}`}
      data-task-id={task.id}
    >
      {dx !== 0 && (
        <div className={`absolute inset-0 flex items-center rounded-lg px-4 text-sm font-medium text-white ${dx > 0 ? 'justify-start bg-amber-400' : 'justify-end bg-emerald-500'}`}>
          {dx > 0 ? t('task.whenDots') : task.status === 'done' ? t('task.reopen') : t('task.complete')}
        </div>
      )}
      <div
        {...(inline ? {} : attributes)}
        {...(inline ? {} : listeners)}
        role={inline ? undefined : 'button'}
        aria-disabled={undefined}
        tabIndex={inline ? undefined : -1}
        onPointerDownCapture={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onClick={() => {
          if (!ui.isDesktop) return ui.expand(task.id);
          return selected || expanded ? ui.expand(expanded ? null : task.id) : ui.select(task.id);
        }}
        onDoubleClick={() => ui.expand(task.id)}
        style={{ transform: dx ? `translateX(${dx}px)` : undefined }}
        className={`relative touch-pan-y rounded-xl outline-none px-2 transition-[background-color,box-shadow,margin] ${
          inline
            ? 'my-3 bg-white px-4 py-3 shadow-[0_4px_24px_rgba(0,0,0,0.10)] ring-1 ring-zinc-200/70 dark:bg-zinc-900 dark:ring-zinc-700 cursor-default'
            : selected && ui.isDesktop
              ? 'bg-sky-100 dark:bg-sky-900/40'
              : 'bg-[var(--surface)] hover:bg-zinc-50 dark:hover:bg-zinc-800/50'
        }`}
      >
        <div className={`flex items-start gap-3.5 md:gap-3 ${inline ? 'mb-2' : 'py-2.5 md:py-[7px]'}`}>
          <button
            type="button"
            role="checkbox"
            aria-checked={done}
            aria-label={done ? t('task.toggleOpen') : t('task.complete')}
            onClick={(e) => {
              e.stopPropagation();
              toggle();
            }}
            onPointerDown={(e) => e.stopPropagation()}
            className={`relative mt-px grid size-[22px] shrink-0 place-items-center rounded-[7px] border-[1.6px] transition-colors before:absolute before:-inset-2.5 before:content-[''] md:mt-[3px] md:size-[15px] md:rounded-[4px] md:border-[1.5px] md:before:-inset-1 ${
              done ? 'border-sky-500 bg-sky-500 text-white' : overdue ? 'border-rose-400' : PRIORITY_TINT[prio] ?? 'border-zinc-300 dark:border-zinc-600 md:border-zinc-400 md:dark:border-zinc-500'
            }`}
          >
            {done && <Check className="size-[15px] md:size-[11px]" strokeWidth={3.5} />}
          </button>
          {inline ? (
            <div className="min-w-0 flex-1">
              <TaskEditor task={task} />
            </div>
          ) : (
            <div className="min-w-0 flex-1">
              <div className="flex items-start gap-1.5">
                {showWhen && start && start <= ui.today && task.status !== 'someday' && (
                  isEvening(task) ? <Moon size={13} className="mt-1 shrink-0 fill-sky-600 text-sky-600" /> : <Star size={13} className="mt-1 shrink-0 fill-amber-400 text-amber-400" />
                )}
                <span className={`line-clamp-2 text-base leading-snug md:text-[15px] ${done ? 'text-zinc-400 line-through decoration-zinc-300' : ''}`}>{title || t('task.untitled')}</span>
                {isFavorite(task) && <Pin size={12} className="mt-1.5 shrink-0 text-zinc-400" aria-label={t('task.favorite')} />}
                {notes && <StickyNote size={12} className="mt-1.5 shrink-0 text-zinc-300 dark:text-zinc-600" aria-hidden="true" />}
              </div>
              {meta.length > 0 && (
                <div className="mt-0.5 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[13px] text-zinc-400 md:text-xs">{meta}</div>
              )}
            </div>
          )}
        </div>
      </div>
    </li>
  );
});
