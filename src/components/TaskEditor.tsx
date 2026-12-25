import { Bell, Bot, Box, CalendarDays, Check, ChevronRight, Copy, Flag, Gauge, Moon, Pin, Repeat, Sparkles, Star, Tag, Timer, Trash2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { ChecklistItem, Task, Visibility } from '../../shared/types.js';
import { formatDeadline, formatShort } from '../../shared/dates.js';
import { describeRule } from '../../shared/recurrence.js';
import { AREAS } from '../lib/lists';
import { deleteTask, duplicateTask, reopenTask, updateTask } from '../lib/queries';
import { checklist, deadline, delegation, isEvening, isFavorite, percentDone, priority, projectId, startDate } from '../../shared/taskFields.js';
import { PRIORITY_TEXT, PRIORITY_TINT, PrioritySelect } from './Priority';
import { joinContent, newId, splitContent } from '../lib/task';
import { showToast } from '../lib/toast';
import { startFocus } from '../lib/focus';
import { BreakdownPanel, useBreakdownAvailable } from './BreakdownPanel';
import { Checklist } from './Checklist';
import { DelegationPanel, delegationStatusClass, delegationStatusLabel } from './DelegationPanel';
import { LinkedKnowledge } from './LinkedKnowledge';
import { RecurrenceEditor } from './RecurrenceEditor';
import { TagEditor } from './TagEditor';
import { projectTitle, useUi } from './UiContext';
import { t, useLang } from '../i18n/index.js';

function useAutosize(ref: React.RefObject<HTMLTextAreaElement | null>, value: string) {
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  }, [ref, value]);
}

export function TaskEditor({ task, variant = 'inline', onDone }: { task: Task; variant?: 'inline' | 'sheet'; onDone?: () => void }) {
  const lang = useLang();
  const ui = useUi();
  const initial = splitContent(task.content);
  const [title, setTitle] = useState(initial.title);
  const [notes, setNotes] = useState(initial.notes);
  const [showRecurrence, setShowRecurrence] = useState(false);
  const [showDelegation, setShowDelegation] = useState(() => !!delegation(task));
  const [breakdownFor, setBreakdownFor] = useState<string | null>(null);
  const canBreakdown = useBreakdownAvailable() && task.status !== 'done';
  const [context, setContext] = useState(typeof task.metadata.context === 'string' ? task.metadata.context : '');
  const notesRef = useRef<HTMLTextAreaElement>(null);
  const titleRef = useRef<HTMLTextAreaElement>(null);
  const contentRef = useRef({ title, notes });
  contentRef.current = { title, notes };
  useAutosize(notesRef, notes);
  useAutosize(titleRef, title);

  const save = () => {
    const { title: t, notes: n } = contentRef.current;
    const next = joinContent(t || initial.title || 'Nieuwe taak', n);
    if (next !== task.content) void updateTask(task, { content: next });
  };

  // Opslaan bij inklappen.
  const saveRef = useRef(save);
  saveRef.current = save;
  useEffect(() => () => saveRef.current(), []);

  const items = checklist(task);
  const setChecklist = (next: ChecklistItem[]) => void updateTask(task, { metadata: { checklist: next.length ? next : null } });
  const start = startDate(task);
  const due = deadline(task);
  const pid = projectId(task);

  const favorite = isFavorite(task);
  const prio = priority(task);

  const duplicate = () => {
    save();
    const copy = duplicateTask(task, t('task.copySuffix'));
    ui.expand(copy.id);
    showToast(t('task.duplicated'));
  };

  const remove = () => {
    void deleteTask(task);
    ui.expand(null);
    showToast(t('toast.taskDeleted'));
  };

  const sheet = variant === 'sheet';
  const whenValue = (() => {
    if (task.status === 'someday') return { icon: null, label: t('list.someday') };
    if (task.status === 'waiting') return { icon: null, label: t('list.waiting') };
    if (start && start <= ui.today)
      return isEvening(task)
        ? { icon: <Moon size={14} className="fill-sky-600 text-sky-600" />, label: t('when.thisEvening') }
        : { icon: <Star size={14} className="fill-amber-400 text-amber-400" />, label: t('when.today') };
    if (start) return { icon: <CalendarDays size={14} className="text-rose-500" />, label: formatShort(start, ui.today) };
    if (task.status === 'inbox') return { icon: null, label: t('list.inbox') };
    if (task.status === 'scheduled') return { icon: <CalendarDays size={14} className="text-rose-500" />, label: t('section.scheduledUndated') };
    if (task.status === 'done') return { icon: null, label: t('list.logbook') };
    return { icon: null, label: t('list.anytime') };
  })();
  const startBreakdown = () => {
    save();
    const current = contentRef.current.title.trim() || initial.title;
    if (current) setBreakdownFor(breakdownFor ? null : current);
  };

  return (
    <div className={sheet ? 'space-y-4' : 'space-y-3 pb-1'} onClick={(e) => e.stopPropagation()}>
      <div className={sheet ? 'flex items-start gap-3' : ''}>
        {sheet && (
          <button
            type="button"
            role="checkbox"
            aria-checked={task.status === 'done'}
            aria-label={task.status === 'done' ? t('task.toggleOpen') : t('task.complete')}
            onClick={() => {
              save();
              // Een afgeronde taak heropent, net als het vinkvak in de lijst.
              if (task.status === 'done') return void reopenTask(task.id);
              ui.complete(task);
              onDone?.();
            }}
            className={`relative mt-1 grid size-[22px] shrink-0 place-items-center rounded-[7px] border-[1.6px] text-white before:absolute before:-inset-2.5 before:content-[''] ${
              task.status === 'done' ? 'border-sky-500 bg-sky-500' : PRIORITY_TINT[prio] ?? 'border-zinc-300 dark:border-zinc-600'
            }`}
          >
            {task.status === 'done' && <Check size={15} strokeWidth={3.5} />}
          </button>
        )}
        <textarea
          ref={titleRef}
          rows={1}
          autoFocus={!initial.title}
          value={title}
          onChange={(e) => setTitle(e.target.value.replace(/\n/g, ' '))}
          onBlur={save}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              notesRef.current?.focus();
            }
          }}
          className={`w-full resize-none bg-transparent font-medium leading-snug outline-none ${sheet ? 'text-xl font-semibold' : 'text-[15px]'}`}
          placeholder={t('task.newTask')}
        />
      </div>
      <textarea
        ref={notesRef}
        value={notes}
        onChange={(e) => setNotes(e.target.value)}
        onBlur={save}
        rows={1}
        placeholder={t('task.notesPlaceholder')}
        className={`w-full resize-none bg-transparent leading-relaxed text-zinc-600 outline-none placeholder:text-zinc-400 dark:text-zinc-300 ${sheet ? 'pl-[34px] text-[15px]' : 'text-sm'}`}
      />

      <div className={sheet ? 'pl-[34px]' : ''}>
        {items.length > 0 && <Checklist items={items} onChange={setChecklist} />}
        {(items.length === 0 || canBreakdown) && (
          <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-zinc-400">
            {items.length === 0 && (
              <button type="button" className="py-1 hover:text-zinc-600" onClick={() => setChecklist([{ id: newId(), text: '', done: false }])}>
                {t('task.addChecklistItem')}
              </button>
            )}
            {canBreakdown && (
              <button
                type="button"
                className={`inline-flex items-center gap-1.5 py-1 hover:text-violet-600 ${breakdownFor ? 'text-violet-600' : ''}`}
                aria-pressed={!!breakdownFor}
                onClick={startBreakdown}
              >
                <Sparkles size={14} /> {t('breakdown.open')}
              </button>
            )}
          </div>
        )}
      </div>

      {breakdownFor && (
        <BreakdownPanel
          title={breakdownFor}
          onClose={() => setBreakdownFor(null)}
          onAdd={(steps) => {
            setChecklist([...items.filter((i) => i.text.trim()), ...steps.map((text) => ({ id: newId(), text, done: false }))]);
            setBreakdownFor(null);
            showToast(t('breakdown.added', { n: steps.length }));
          }}
        />
      )}

      <div className="rounded-2xl bg-black/[0.035] px-4 dark:bg-white/[0.06]">
        <button type="button" className="prop-row" onClick={() => ui.openPicker({ task, mode: 'when' })}>
          <span className="prop-label">
            <CalendarDays size={16} /> {t('task.when')}
          </span>
          <span className="prop-value inline-flex items-center gap-1.5">
            {whenValue.icon}
            {whenValue.label}
          </span>
        </button>
        <button type="button" className="prop-row" onClick={() => ui.openPicker({ task, mode: 'deadline' })}>
          <span className="prop-label">
            <Flag size={16} /> {t('task.deadline')}
          </span>
          <span className={`prop-value ${!due ? '!text-zinc-400' : due <= ui.today ? '!text-rose-600' : ''}`}>
            {due ? [...new Set([formatShort(due, ui.today), formatDeadline(due, ui.today)])].join(' · ') : t('task.none')}
          </span>
        </button>
        {(start || due) && (
          <label className="prop-row cursor-pointer">
            <span className="prop-label">
              <Bell size={16} /> {t('when.reminder')}
            </span>
            <input
              type="time"
              value={task.metadata.reminder_time ?? ''}
              onChange={(e) => void updateTask(task, { metadata: { reminder_time: e.target.value || null } })}
              className="bg-transparent text-right text-[15px] outline-none"
            />
          </label>
        )}
        <label className="prop-row cursor-pointer">
          <span className="prop-label">
            <Gauge size={16} /> {t('priority.label')}
          </span>
          <PrioritySelect
            value={prio}
            onChange={(p) => void updateTask(task, { metadata: { priority: p || null } })}
            className={`prop-select ${prio >= 3 ? PRIORITY_TEXT[prio] : prio === 0 ? 'text-zinc-400' : ''}`}
          />
        </label>
        <label className="prop-row cursor-pointer">
          <span className="prop-label">
            <Box size={16} /> {t('task.project')}
          </span>
          <select
            value={pid ?? ''}
            onChange={(e) => {
              const next = e.target.value || null;
              const project = next ? ui.projectsById.get(next) : undefined;
              void updateTask(task, {
                metadata: { project_id: next },
                ...(project ? { visibility: project.visibility } : {})
              });
            }}
            className={`prop-select ${pid ? '' : 'text-zinc-400'}`}
            aria-label={t('task.project')}
          >
            <option value="">{t('task.noProject')}</option>
            {AREAS.map((area) => {
              const inArea = ui.projects.filter((p) => p.visibility === area.id && p.status !== 'done');
              return inArea.length ? (
                <optgroup key={area.id} label={area.label}>
                  {inArea.map((p) => (
                    <option key={p.id} value={p.id}>
                      {projectTitle(p)}
                    </option>
                  ))}
                </optgroup>
              ) : null;
            })}
          </select>
        </label>
        <div className="prop-row">
          <span className="prop-label">
            <Tag size={16} /> {t('task.tags')}
          </span>
          <div className="min-w-0 flex-1 [&>div]:justify-end [&_input]:text-right">
            <TagEditor tags={task.tags} allTags={ui.allTags} onChange={(tags) => void updateTask(task, { tags })} />
          </div>
        </div>
        <button type="button" className="prop-row" onClick={() => setShowRecurrence(true)}>
          <span className="prop-label">
            <Repeat size={16} /> {t('task.repeat')}
          </span>
          <span className={`prop-value ${task.metadata.recurrence ? '' : '!text-zinc-400'}`}>
            {task.metadata.recurrence ? describeRule(task.metadata.recurrence, lang) : t('task.none')}
          </span>
        </button>
        {(task.status !== 'done' || delegation(task)) && (
          <button type="button" className="prop-row" onClick={() => setShowDelegation((v) => !v)}>
            <span className="prop-label">
              <Bot size={16} /> {t('delegation.rowLabel')}
            </span>
            <span className={`prop-value ${delegation(task) ? delegationStatusClass(delegation(task)!) : '!text-zinc-400'}`}>
              {delegation(task) ? delegationStatusLabel(delegation(task)!) : t('task.none')}
            </span>
          </button>
        )}
        <label className="prop-row cursor-pointer">
          <span className="prop-label">
            <Pin size={16} /> {t('task.pinned')}
          </span>
          <input
            type="checkbox"
            role="switch"
            checked={favorite}
            onChange={() => void updateTask(task, { metadata: { favorite: favorite ? null : true } })}
            className="switch"
            aria-label={favorite ? t('task.unfavorite') : t('task.favorite')}
          />
        </label>
      </div>

      {showDelegation && (
        <DelegationPanel
          task={task}
          onClose={() => setShowDelegation(false)}
          getPendingContent={() => joinContent(contentRef.current.title || initial.title || 'Nieuwe taak', contentRef.current.notes)}
        />
      )}

      <details className="group rounded-2xl bg-black/[0.035] px-4 py-3 dark:bg-white/[0.06]">
        <summary className="flex cursor-pointer list-none items-center justify-between text-[15px] text-zinc-500 [&::-webkit-details-marker]:hidden">
          {t('task.more')}
          <ChevronRight size={16} className="transition-transform group-open:rotate-90" />
        </summary>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <label className="field">
            <span className="section-label">{t('task.area')}</span>
            <select value={task.visibility} onChange={(e) => void updateTask(task, { visibility: e.target.value as Visibility })} className="input">
              {AREAS.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.label}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span className="section-label">{t('task.progress')}</span>
            <select
              value={percentDone(task)}
              onChange={(e) => void updateTask(task, { metadata: { percent_done: Number(e.target.value) || null } })}
              className="input"
            >
              {Array.from({ length: 11 }, (_, i) => i * 10).map((p) => (
                <option key={p} value={p}>
                  {p}%
                </option>
              ))}
            </select>
          </label>
          <label className="field sm:col-span-2">
            <span className="section-label">{t('task.context')}</span>
            <textarea
              value={context}
              onChange={(e) => setContext(e.target.value)}
              onBlur={() => context !== (task.metadata.context ?? '') && void updateTask(task, { metadata: { context: context || null } })}
              rows={2}
              className="input resize-y"
              placeholder={t('task.contextPlaceholder')}
            />
          </label>
        </div>
        <div className="mt-3">
          <LinkedKnowledge taskId={task.id} />
        </div>
        {typeof task.metadata.source === 'string' && <p className="mt-3 text-xs text-zinc-400">{t('task.source', { source: task.metadata.source })}</p>}
        <div className="mt-3 flex items-center gap-4">
          <button type="button" onClick={duplicate} className="inline-flex items-center gap-1.5 text-xs text-sky-600 hover:underline">
            <Copy size={13} /> {t('task.duplicateTask')}
          </button>
          <button type="button" onClick={remove} className="inline-flex items-center gap-1.5 text-xs text-rose-600 hover:underline">
            <Trash2 size={13} /> {t('task.deleteTask')}
          </button>
        </div>
      </details>

      {task.status !== 'done' && (
        <div className={`flex gap-2.5 ${sheet ? 'pt-1' : 'justify-end'}`}>
          {sheet && (
            <button
              type="button"
              className="focus-btn flex-1"
              onClick={() => {
                save();
                ui.complete(task);
                onDone?.();
              }}
            >
              <Check size={18} strokeWidth={2.5} /> {t('task.complete')}
            </button>
          )}
          <button
            type="button"
            className={sheet ? 'focus-btn focus-btn-primary flex-1' : 'btn inline-flex items-center gap-1.5 text-sky-600'}
            onClick={() => {
              save();
              startFocus(task, contentRef.current.title || initial.title);
              onDone?.();
            }}
          >
            <Timer size={sheet ? 18 : 15} /> {t('focus.open')}
          </button>
        </div>
      )}

      {showRecurrence && (
        <RecurrenceEditor task={task} open={showRecurrence} onClose={() => setShowRecurrence(false)} />
      )}
    </div>
  );
}
