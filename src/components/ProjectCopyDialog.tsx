import { useState, type FormEvent } from 'react';
import { todayISO } from '../../shared/dates.js';
import type { Project } from '../../shared/types.js';
import { api } from '../lib/api';
import { queryClient } from '../lib/queries';
import { showToast } from '../lib/toast';
import { t } from '../i18n/index.js';
import { Modal } from './Modal';
import { projectTitle } from './UiContext';

/** Een eerder project als sjabloon: zelfde taken, schone voortgang, datums opgeschoven. */
export function ProjectCopyDialog({ project, onClose, onCopied }: { project: Project; onClose: () => void; onCopied: (id: string) => void }) {
  const [name, setName] = useState(`${projectTitle(project)} ${t('task.copySuffix')}`);
  const [start, setStart] = useState(todayISO());
  const [includeDone, setIncludeDone] = useState(true);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy || !name.trim() || !start) return;
    setBusy(true);
    try {
      const r = await api.copyProject(project.id, { name: name.trim(), start_date: start, include_done: includeDone });
      queryClient.setQueryData<Project[]>(['projects'], (old) => [...(old ?? []), r.project]);
      void queryClient.invalidateQueries({ queryKey: ['tasks'] });
      showToast(r.failed ? t('project.copyPartial', { n: r.copied, failed: r.failed }) : t('project.copied', { n: r.copied }));
      onClose();
      onCopied(r.project.id);
    } catch (err) {
      setBusy(false);
      showToast(t('project.copyFailed', { error: err instanceof Error ? err.message : '' }));
    }
  };

  return (
    <Modal open onClose={onClose} label={t('project.copy')}>
      <form className="space-y-4 p-5 text-sm" onSubmit={(e) => void submit(e)}>
        <h2 className="text-center font-semibold">{t('project.copy')}</h2>
        <label className="field">
          <span className="section-label">{t('project.copyName')}</span>
          <input autoFocus className="input" value={name} maxLength={200} onChange={(e) => setName(e.target.value)} />
        </label>
        <label className="field">
          <span className="section-label">{t('project.copyStart')}</span>
          <input type="date" required className="input" value={start} onChange={(e) => setStart(e.target.value)} />
          <span className="text-xs text-zinc-500">{t('project.copyStartHelp')}</span>
        </label>
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={includeDone} onChange={(e) => setIncludeDone(e.target.checked)} /> {t('project.copyDone')}
        </label>
        <button type="submit" disabled={busy || !name.trim()} className="focus-btn focus-btn-primary w-full disabled:opacity-40">
          {busy ? t('project.copying') : t('project.copyAction')}
        </button>
      </form>
    </Modal>
  );
}
