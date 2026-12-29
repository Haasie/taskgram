import { Box, CalendarDays, Flag, Moon, MoreHorizontal, Star, Archive, Inbox, Repeat, Sparkles } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import type { Visibility } from '../../shared/types.js';
import { formatShort, todayISO } from '../../shared/dates.js';
import { describeRule } from '../../shared/recurrence.js';
import { AREAS } from '../lib/lists';
import { createTask } from '../lib/queries';
import { joinContent } from '../lib/task';
import { parseQuickAdd } from '../lib/quickAdd';
import { PRIORITY_TEXT, PrioritySelect, priorityLabel } from './Priority';
import { whenPatch, type WhenChoice } from '../lib/when';
import { Calendar } from './Calendar';
import { Modal } from './Modal';
import { TagEditor } from './TagEditor';
import { projectTitle, useUi } from './UiContext';
import { t, useLang } from '../i18n/index.js';

export type QuickEntryDefaults = { when?: WhenChoice; projectId?: string; visibility?: Visibility; title?: string; notes?: string };

export function QuickEntry({ open, defaults, onClose }: { open: boolean; defaults: QuickEntryDefaults; onClose: () => void }) {
  const lang = useLang();
  const ui = useUi();
  const [title, setTitle] = useState('');
  const [notes, setNotes] = useState('');
  const [tags, setTags] = useState<string[]>([]);
  const [when, setWhen] = useState<WhenChoice>(defaults.when ?? { kind: 'inbox' });
  const [due, setDue] = useState<string | null>(null);
  const [projectId, setProjectId] = useState(defaults.projectId ?? '');
  const [visibility, setVisibility] = useState<Visibility>(defaults.visibility ?? 'personal');
  const [priority, setPriority] = useState(0);
  const [calendar, setCalendar] = useState<'when' | 'deadline' | null>(null);
  const [saving, setSaving] = useState(false);
  const [more, setMore] = useState(false);

  const whenOptions: { choice: WhenChoice; label: string; icon: React.ReactNode }[] = [
    { choice: { kind: 'inbox' }, label: t('list.inbox'), icon: <Inbox size={14} className="text-sky-500" /> },
    { choice: { kind: 'today' }, label: t('when.today'), icon: <Star size={14} className="fill-amber-400 text-amber-400" /> },
    { choice: { kind: 'evening' }, label: t('when.thisEvening'), icon: <Moon size={14} className="fill-sky-600 text-sky-600" /> },
    { choice: { kind: 'anytime' }, label: t('list.anytime'), icon: null },
    { choice: { kind: 'someday' }, label: t('when.someday'), icon: <Archive size={14} className="text-amber-700/70" /> }
  ];

  useEffect(() => {
    if (!open) return;
    setTitle(defaults.title ?? '');
    setNotes(defaults.notes ?? '');
    setTags([]);
    setDue(null);
    setPriority(0);
    setCalendar(null);
    setMore(!!defaults.notes);
    setWhen(defaults.when ?? { kind: 'inbox' });
    setProjectId(defaults.projectId ?? '');
    setVisibility(defaults.projectId ? ui.projectsById.get(defaults.projectId)?.visibility ?? 'personal' : defaults.visibility ?? 'personal');
    // Alleen bij openen: verversende projecten mogen wat je al typte niet wissen.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, defaults]);

  const magic = useMemo(
    () => parseQuickAdd(title, { today: ui.today, projects: ui.projects.map((p) => ({ id: p.id, title: projectTitle(p) })) }),
    [title, ui.today, ui.projects]
  );
  const magicProject = magic.projectId ? ui.projectsById.get(magic.projectId) : undefined;
  const hasMagic = magic.tags.length > 0 || magic.projectId || magic.priority || magic.when || magic.due || magic.recurrence;

  const submit = async (keepOpen = false) => {
    if (!title.trim() || saving) return;
    setSaving(true);
    // Quick Add Magic gaat voor de standaardwaarden van de huidige lijst.
    const pid = magic.projectId ?? projectId;
    const area = magicProject?.visibility ?? visibility;
    const chosen = magic.when ?? when;
    // Een taak in een project of met datum hoort niet meer in de Inbox.
    const effective: WhenChoice = chosen.kind === 'inbox' && pid ? { kind: 'anytime' } : chosen;
    const patch = whenPatch(effective, todayISO());
    const deadlineDate = magic.due ?? due;
    const prio = magic.priority ?? priority;
    const task = await createTask({
      content: joinContent(magic.title || title, notes),
      status: patch.status,
      tags: [...new Set([...tags, ...magic.tags])],
      visibility: area,
      metadata: {
        ...patch.metadata,
        ...(deadlineDate ? { due_date: deadlineDate } : {}),
        ...(pid ? { project_id: pid } : {}),
        ...(prio ? { priority: prio } : {}),
        ...(magic.recurrence ? { recurrence: magic.recurrence } : {})
      }
    });
    setSaving(false);
    if (!task) return;
    if (keepOpen) {
      setTitle('');
      setNotes('');
    } else onClose();
  };

  const whenText =
    when.kind === 'date' ? formatShort(when.date, ui.today) : whenOptions.find((o) => o.choice.kind === when.kind)?.label;

  const defaultWhen: WhenChoice = defaults.when ?? { kind: 'inbox' };
  const pick = (choice: WhenChoice) => {
    setCalendar(null);
    // Nogmaals tikken op de actieve keuze zet hem terug naar de standaard van deze lijst.
    setWhen(when.kind === choice.kind && choice.kind !== defaultWhen.kind ? defaultWhen : choice);
  };
  const project = projectId ? ui.projectsById.get(projectId) : undefined;
  const primary = whenOptions.filter((o) => o.choice.kind === 'today' || o.choice.kind === 'evening');
  const secondary = whenOptions.filter((o) => o.choice.kind !== 'today' && o.choice.kind !== 'evening');

  return (
    <Modal open={open} onClose={onClose} label={t('task.newTask')} wide>
      <form
        className="space-y-3.5 px-5 pb-5 pt-2 sm:pt-5"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <input
          autoFocus
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder={t('task.newTask')}
          className="w-full bg-transparent text-xl font-medium outline-none placeholder:text-zinc-400"
          onKeyDown={(e) => {
            if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
              e.preventDefault();
              void submit(true);
            }
          }}
        />
        {hasMagic ? (
          <div className="flex flex-wrap items-center gap-1.5 text-xs text-zinc-500" data-testid="quick-add-magic">
            <Sparkles size={13} className="text-violet-500" />
            {magic.tags.map((tag) => (
              <span key={tag} className="tag">
                {tag}
              </span>
            ))}
            {magicProject && <span className="chip">{projectTitle(magicProject)}</span>}
            {magic.priority && <span className={`chip ${PRIORITY_TEXT[magic.priority] ?? ''}`}>{priorityLabel(magic.priority)}</span>}
            {magic.when && (
              <span className="chip">
                {magic.when.kind === 'date' ? formatShort(magic.when.date, ui.today) : whenOptions.find((o) => o.choice.kind === magic.when!.kind)?.label}
              </span>
            )}
            {magic.due && (
              <span className="chip">
                <Flag size={12} /> {formatShort(magic.due, ui.today)}
              </span>
            )}
            {magic.recurrence && (
              <span className="chip">
                <Repeat size={12} /> {describeRule(magic.recurrence, lang)}
              </span>
            )}
          </div>
        ) : (
          !title && <p className={`text-xs text-zinc-400 ${more ? '' : 'hidden sm:block'}`}>{t('quickEntry.magicHint')}</p>
        )}

        <div className="flex flex-wrap gap-2">
          {primary.map((o) => (
            <button key={o.label} type="button" onClick={() => pick(o.choice)} className={`chip ${when.kind === o.choice.kind ? 'chip-active' : ''}`}>
              {o.icon}
              {o.label}
            </button>
          ))}
          <button type="button" onClick={() => setCalendar(calendar === 'when' ? null : 'when')} className={`chip ${when.kind === 'date' ? 'chip-active' : ''}`}>
            <CalendarDays size={14} /> {when.kind === 'date' ? whenText : t('when.dateDots')}
          </button>
          <label className={`chip relative cursor-pointer ${projectId ? 'chip-active' : ''}`}>
            <Box size={14} />
            <span className="max-w-[9rem] truncate">{project ? projectTitle(project) : t('task.project')}</span>
            <select
              value={projectId}
              onChange={(e) => {
                setProjectId(e.target.value);
                const p = ui.projectsById.get(e.target.value);
                if (p) setVisibility(p.visibility);
              }}
              className="absolute inset-0 cursor-pointer opacity-0"
              aria-label={t('task.project')}
            >
              <option value="">{t('task.noProject')}</option>
              {ui.projects
                .filter((p) => p.status !== 'done')
                .map((p) => (
                  <option key={p.id} value={p.id}>
                    {projectTitle(p)}
                  </option>
                ))}
            </select>
          </label>
          <button
            type="button"
            onClick={() => setMore(!more)}
            aria-expanded={more}
            aria-label={t('task.more')}
            title={t('task.more')}
            className={`chip ${more || due || priority || tags.length || notes || secondary.some((o) => o.choice.kind === when.kind) ? 'chip-active' : ''}`}
          >
            <MoreHorizontal size={16} />
          </button>
        </div>

        {calendar && (
          <div className="rounded-2xl bg-black/[0.035] p-2 dark:bg-white/[0.06]">
            <Calendar
              value={calendar === 'when' ? (when.kind === 'date' ? when.date : null) : due}
              onPick={(d) => {
                if (calendar === 'when') setWhen({ kind: 'date', date: d });
                else setDue(d);
                setCalendar(null);
              }}
            />
            {calendar === 'deadline' && due && (
              <button type="button" className="mt-2 text-xs text-rose-600" onClick={() => (setDue(null), setCalendar(null))}>
                {t('task.clearDeadline')}
              </button>
            )}
          </div>
        )}

        {more && (
          <div className="space-y-3 rounded-2xl bg-black/[0.035] p-3 dark:bg-white/[0.06]">
            <div className="flex flex-wrap gap-2">
              {secondary.map((o) => (
                <button key={o.label} type="button" onClick={() => pick(o.choice)} className={`chip bg-white dark:bg-zinc-800 ${when.kind === o.choice.kind ? 'chip-active' : ''}`}>
                  {o.icon}
                  {o.label}
                </button>
              ))}
              <button type="button" onClick={() => setCalendar(calendar === 'deadline' ? null : 'deadline')} className={`chip bg-white dark:bg-zinc-800 ${due ? 'chip-active' : ''}`}>
                <Flag size={14} /> {due ? formatShort(due, ui.today) : t('task.deadline')}
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <PrioritySelect value={priority} onChange={setPriority} />
              <select value={visibility} onChange={(e) => setVisibility(e.target.value as Visibility)} className="input" aria-label={t('task.area')}>
                {AREAS.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.label}
                  </option>
                ))}
              </select>
            </div>
            <TagEditor tags={tags} allTags={ui.allTags} onChange={setTags} />
            <textarea value={notes} onChange={(e) => setNotes(e.target.value)} placeholder={t('task.notesPlaceholder')} rows={2} className="w-full resize-none bg-transparent text-sm outline-none" />
          </div>
        )}

        <div className="flex items-center justify-end gap-2 pt-1">
          <span className="mr-auto hidden text-xs text-zinc-400 sm:inline">{t('quickEntry.shortcutHelp')}</span>
          <button type="button" onClick={onClose} className="btn hidden sm:inline-flex">
            {t('quickEntry.cancel')}
          </button>
          <button type="submit" disabled={!title.trim() || saving} className="focus-btn focus-btn-primary w-full disabled:opacity-40 sm:min-h-0 sm:w-auto sm:px-4 sm:py-1.5 sm:text-sm">
            {saving ? t('task.saving') : t('task.add')}
          </button>
        </div>
      </form>
    </Modal>
  );
}
