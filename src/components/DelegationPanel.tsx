import { Bot, ExternalLink, RotateCcw, Send, X } from 'lucide-react';
import { useState } from 'react';
import type { DelegationMode, DelegationStatus, DelegationTarget, Task, TaskDelegation } from '../../shared/types.js';
import { delegation } from '../../shared/taskFields.js';
import { isPaseoDelegation, resolveDelegationLink } from '../../shared/delegationLinks.js';
import { t } from '../i18n/index.js';
import { isMobile } from '../lib/push.js';
import { updateTask } from '../lib/queries';
import { showToast } from '../lib/toast';

export const DELEGATION_TARGETS: { id: DelegationTarget; labelKey: Parameters<typeof t>[0] }[] = [
  { id: 'auto', labelKey: 'delegation.target.auto' },
  { id: 'kennis', labelKey: 'delegation.target.kennis' },
  { id: 'werk', labelKey: 'delegation.target.werk' },
  { id: 'homelab', labelKey: 'delegation.target.homelab' },
  { id: 'mail', labelKey: 'delegation.target.mail' },
  { id: 'financien', labelKey: 'delegation.target.financien' },
  { id: 'assistant', labelKey: 'delegation.target.assistant' },
  { id: 'paseo', labelKey: 'delegation.target.paseo' },
  { id: 'antigravity', labelKey: 'delegation.target.antigravity' },
  { id: 'claudecode', labelKey: 'delegation.target.claudecode' }
];

export const DELEGATION_MODES: { id: DelegationMode; labelKey: Parameters<typeof t>[0] }[] = [
  { id: 'research', labelKey: 'delegation.mode.research' },
  { id: 'prepare', labelKey: 'delegation.mode.prepare' },
  { id: 'execute', labelKey: 'delegation.mode.execute' }
];

const STATUS_STYLE: Record<DelegationStatus, string> = {
  queued: 'text-sky-600 dark:text-sky-400',
  running: 'text-sky-600 dark:text-sky-400',
  needs_input: 'text-amber-600 dark:text-amber-400',
  review: 'text-emerald-600 dark:text-emerald-400',
  done: 'text-zinc-500',
  failed: 'text-rose-600 dark:text-rose-400'
};

export function delegationStatusLabel(d: TaskDelegation): string {
  const who = d.resolved_target || d.target;
  const suffix = who && who !== 'auto' ? ` · ${who === 'paseo' ? (d.project ? `Paseo (${d.project})` : 'Paseo') : `@${who}`}` : '';
  const statusKey = `delegation.status.${d.status}` as Parameters<typeof t>[0];
  return `${t(statusKey)}${suffix}`;
}

export function delegationStatusClass(d: TaskDelegation): string {
  return STATUS_STYLE[d.status] ?? 'text-zinc-500';
}

export function DelegationPanel({
  task,
  onClose,
  getPendingContent
}: {
  task: Task;
  onClose: () => void;
  getPendingContent?: () => string;
}) {
  const current = delegation(task);
  const [target, setTarget] = useState<DelegationTarget>(current?.target ?? 'auto');
  const [mode, setMode] = useState<DelegationMode>(current?.mode ?? 'prepare');
  const [project, setProject] = useState(current?.project ?? '');
  const [instruction, setInstruction] = useState(current?.instruction ?? '');
  const [editing, setEditing] = useState(!current);

  const send = () => {
    const nextTags = task.tags.some((tag) => tag.toLowerCase() === 'agent') ? task.tags : [...task.tags, 'agent'];
    const nextDelegation: TaskDelegation = {
      target,
      resolved_target: null,
      mode,
      status: 'queued',
      project: project.trim() || null,
      instruction: instruction.trim() || null,
      summary: null,
      error: null,
      queued_at: new Date().toISOString(),
      prev_status: task.status === 'waiting' ? current?.prev_status ?? 'next' : task.status
    };
    const nextContent = getPendingContent?.();
    void updateTask(task, {
      ...(nextContent && nextContent !== task.content ? { content: nextContent } : {}),
      tags: nextTags,
      metadata: { delegation: nextDelegation }
    });
    showToast(t('delegation.queuedToast'));
    setEditing(false);
  };

  const clear = () => {
    void updateTask(task, { metadata: { delegation: null } });
    showToast(t('delegation.clearedToast'));
    onClose();
  };

  const link = resolveDelegationLink(current, { mobile: isMobile() });

  return (
    <div className="rounded-2xl bg-black/[0.035] p-4 dark:bg-white/[0.06] space-y-3">
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-sm font-medium">
          <Bot size={15} className="text-sky-600 dark:text-sky-400" />
          {t('delegation.title')}
        </span>
        <button type="button" onClick={onClose} className="rounded-lg p-1 text-zinc-400 hover:text-zinc-600" aria-label={t('breakdown.cancel')}>
          <X size={15} />
        </button>
      </div>

      {current && !editing ? (
        <div className="space-y-2.5 text-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className={`font-medium ${delegationStatusClass(current)}`}>{delegationStatusLabel(current)}</span>
            <span className="text-xs text-zinc-500">{t(`delegation.mode.${current.mode}` as Parameters<typeof t>[0])}</span>
          </div>
          {current.summary && <p className="text-zinc-600 dark:text-zinc-300 leading-relaxed">{current.summary}</p>}
          {current.error && <p className="text-rose-600 dark:text-rose-400 text-xs">{current.error}</p>}
          <div className="flex flex-wrap items-center gap-2 pt-1">
            {link && current && (
              <a
                href={link.href}
                target={link.openInNewTab ? '_blank' : undefined}
                rel={link.openInNewTab ? 'noopener noreferrer' : undefined}
                className="btn inline-flex items-center gap-1.5 text-sky-600 dark:text-sky-400"
              >
                <ExternalLink size={14} />
                {isPaseoDelegation(current) ? t('delegation.openPaseo') : t('delegation.openMatrix')}
              </a>
            )}
            <button type="button" onClick={() => setEditing(true)} className="btn inline-flex items-center gap-1.5">
              <RotateCcw size={14} /> {t('delegation.resend')}
            </button>
            <button type="button" onClick={clear} className="ml-auto text-xs text-zinc-400 hover:text-rose-600">
              {t('delegation.clear')}
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-2.5">
          <div className="grid gap-2.5 sm:grid-cols-2">
            <label className="field">
              <span className="section-label">{t('delegation.who')}</span>
              <select value={target} onChange={(e) => setTarget(e.target.value as DelegationTarget)} className="input">
                {DELEGATION_TARGETS.map((item) => (
                  <option key={item.id} value={item.id}>
                    {t(item.labelKey)}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span className="section-label">{t('delegation.modeLabel')}</span>
              <select value={mode} onChange={(e) => setMode(e.target.value as DelegationMode)} className="input">
                {DELEGATION_MODES.map((m) => (
                  <option key={m.id} value={m.id}>
                    {t(m.labelKey)}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {(target === 'paseo' || target === 'auto') && (
            <label className="field">
              <span className="section-label">{t('delegation.project')}</span>
              <input
                type="text"
                value={project}
                onChange={(e) => setProject(e.target.value)}
                placeholder={t('delegation.projectPlaceholder')}
                className="input"
              />
            </label>
          )}

          <label className="field">
            <span className="section-label">{t('delegation.instruction')}</span>
            <input
              type="text"
              value={instruction}
              onChange={(e) => setInstruction(e.target.value)}
              placeholder={t('delegation.instructionPlaceholder')}
              className="input"
            />
          </label>

          <div className="flex items-center justify-end gap-2 pt-1">
            {current && (
              <button type="button" onClick={() => setEditing(false)} className="btn">
                {t('radar.cancel')}
              </button>
            )}
            <button type="button" onClick={send} className="btn btn-primary inline-flex items-center gap-1.5">
              <Send size={14} /> {t('delegation.send')}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
