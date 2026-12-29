import { RotateCcw } from 'lucide-react';
import { formatLong } from '../../shared/dates.js';
import { checklist, completionDay, projectId } from '../../shared/taskFields.js';
import type { Task } from '../../shared/types.js';
import { queryClient, reopenTask } from '../lib/queries';
import { splitContent } from '../lib/task';
import { t, useLang } from '../i18n/index.js';
import { Modal } from './Modal';
import { projectTitle, useUi } from './UiContext';

/** Een afgeronde taak uit Snel zoeken: nalezen, en eventueel heropenen. */
export function DoneTaskDialog({ task, onClose }: { task: Task | null; onClose: () => void }) {
  useLang();
  const ui = useUi();
  if (!task) return null;
  const { title, notes } = splitContent(task.content);
  const day = completionDay(task);
  const project = ui.projectsById.get(projectId(task) ?? '');
  const reopen = () => {
    // Afgeronde taken staan niet in de takenlijst; zet hem erbij zodat de core hem kan heropenen.
    queryClient.setQueryData<Task[]>(['tasks'], (old) => [task, ...(old ?? []).filter((x) => x.id !== task.id)]);
    void reopenTask(task.id);
    onClose();
    ui.openTask({ ...task, status: 'next' });
  };
  return (
    <Modal open onClose={onClose} label={title} wide>
      <div className="space-y-3 p-5 text-sm">
        <h2 className="text-lg font-semibold">{title}</h2>
        <p className="text-zinc-500">{[day && t('quickFind.doneOn', { date: formatLong(day) }), project && projectTitle(project)].filter(Boolean).join(' · ')}</p>
        {notes && <p className="whitespace-pre-wrap break-words">{notes}</p>}
        {checklist(task).length > 0 && (
          <ul className="space-y-1">
            {checklist(task).map((i) => (
              <li key={i.id}>{i.done ? '✓' : '○'} {i.text}</li>
            ))}
          </ul>
        )}
        <div className="flex justify-end">
          <button type="button" className="btn inline-flex items-center gap-1.5" onClick={reopen}>
            <RotateCcw size={14} /> {t('quickFind.reopen')}
          </button>
        </div>
      </div>
    </Modal>
  );
}
