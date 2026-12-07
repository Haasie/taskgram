import { useDroppable } from '@dnd-kit/core';
import { Plus, Search, Box, Settings } from 'lucide-react';
import { useSyncExternalStore } from 'react';
import type { ReactNode } from 'react';
import type { Project, Task, Visibility } from '../../shared/types.js';
import { AREAS, countFor, overdueCount, type ListKind } from '../lib/lists';
import { isFavorite, isOpen, projectId } from '../../shared/taskFields.js';
import { loadSavedFilters, subscribeSavedFilters } from '../lib/filters';
import type { Route } from '../lib/useHashView';
import { EXTRA_META, LIST_META, ProgressRing } from './icons';
import { projectTitle } from './UiContext';
import { useSyncStatus } from '../lib/sync';
import { SyncIndicator } from './SyncIndicator';
import { t, useLang } from '../i18n/index.js';
import { isRadarProject, radarMeta, radarTitle } from '../../shared/radar.js';
import { ModuleIcon, moduleTitle, useEnabledModules } from '../lib/modules';

type Props = {
  route: Route;
  tasks: Task[];
  projects: Project[];
  today: string;
  onNavigate: (route: Route) => void;
  onNewProject: (area: Visibility) => void;
  onSearch: () => void;
  onOpenConflicts?: () => void;
  onOpenSettings?: () => void;
  user?: string;
};

function Item({ id, active, onClick, icon, label, count, alert }: { id: string; active: boolean; onClick: () => void; icon: ReactNode; label: string; count?: number; alert?: number }) {
  const { setNodeRef, isOver } = useDroppable({ id: `drop:${id}` });
  return (
    <button
      ref={setNodeRef}
      type="button"
      onClick={onClick}
      className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-[16px] md:gap-2.5 md:rounded-md md:px-2.5 md:py-1 md:text-sm ${
        isOver ? 'bg-sky-500 text-white' : active ? 'bg-zinc-200/80 dark:bg-zinc-700/60' : 'hover:bg-zinc-200/50 dark:hover:bg-zinc-800'
      }`}
    >
      {icon}
      <span className="flex-1 truncate">{label}</span>
      {/* Eén getal; rood als er iets te laat is, zodat je niet twee tellers hoeft te lezen. */}
      {alert ? (
        <span className="min-w-5 rounded-full bg-rose-500 px-1.5 text-center text-[11px] leading-5 font-semibold text-white" title={t('sidebar.countOverdue', { count: (count ?? 0) || alert, n: alert })}>
          {(count ?? 0) || alert}
        </span>
      ) : (
        !!count && <span className="text-[13px] text-zinc-400 md:text-xs">{count}</span>
      )}
    </button>
  );
}

const MAIN: ListKind[] = ['inbox', 'today', 'upcoming', 'anytime', 'someday'];
const EXTRA: ListKind[] = ['waiting', 'logbook'];
const FavoritesIcon = EXTRA_META.favorites.Icon;
const FilterIcon = EXTRA_META.filter.Icon;

/** Radarprojecten eerst, op hun code (P01, P02 …); daarna de overige projecten in hun eigen volgorde. */
function sortForSidebar(projects: Project[]): Project[] {
  const radar = projects.filter((p) => isRadarProject(p)).sort((a, b) => (radarMeta(a).code ?? '').localeCompare(radarMeta(b).code ?? ''));
  return [...radar, ...projects.filter((p) => !isRadarProject(p))];
}

export function Sidebar({ route, tasks, projects, today, onNavigate, onNewProject, onSearch, onOpenConflicts, onOpenSettings, user }: Props) {
  useLang();
  const modules = useEnabledModules();
  const { online } = useSyncStatus();
  const savedFilters = useSyncExternalStore(subscribeSavedFilters, loadSavedFilters);
  const favorites = tasks.filter((t) => isOpen(t) && isFavorite(t)).length;

  const listItem = (kind: ListKind) => {
    const { label, Icon, color } = LIST_META[kind];
    const count = kind === 'logbook' || kind === 'upcoming' ? undefined : countFor(tasks, kind, today);
    return (
      <Item
        key={kind}
        id={kind}
        active={route.kind === kind}
        onClick={() => onNavigate({ kind })}
        icon={<Icon size={17} className={`${color} ${kind === 'today' ? 'fill-amber-400' : ''}`} />}
        label={label}
        count={count}
        alert={kind === 'today' ? overdueCount(tasks, today) : undefined}
      />
    );
  };

  return (
    <nav className="flex h-full flex-col gap-4 overflow-y-auto px-3 pb-[calc(var(--tabbar-space)+1rem)] pt-[max(1rem,env(safe-area-inset-top))] md:pb-4">
      <button type="button" onClick={onSearch} className="flex items-center gap-2 rounded-xl bg-zinc-200/60 px-3 py-2.5 text-[15px] text-zinc-500 md:rounded-lg md:py-2 md:text-sm dark:bg-zinc-800">
        <Search size={15} /> {t('sidebar.quickFind')} <kbd className="ml-auto hidden text-xs md:inline">/</kbd>
      </button>
      <div className="space-y-0.5">{MAIN.map(listItem)}</div>
      <div className="space-y-0.5">
        {listItem('waiting')}
        <Item
          id="favorites"
          active={route.kind === 'favorites'}
          onClick={() => onNavigate({ kind: 'favorites' })}
          icon={<FavoritesIcon size={17} className={EXTRA_META.favorites.color} />}
          label={EXTRA_META.favorites.label}
          count={favorites || undefined}
        />
        {EXTRA.filter((k) => k !== 'waiting').map(listItem)}
      </div>

      <div className="space-y-0.5">
        <div className="group flex items-center">
          <span className="section-label flex-1 px-2.5">{t('filter.saved')}</span>
          <button
            type="button"
            title={t('filter.new')}
            aria-label={t('filter.new')}
            onClick={() => onNavigate({ kind: 'filter', query: '' })}
            className="icon-btn opacity-60 md:opacity-0 md:group-hover:opacity-60"
          >
            <Plus size={15} />
          </button>
        </div>
        {savedFilters.map((f) => (
          <Item
            key={f.id}
            id={`filter:${f.id}`}
            active={route.kind === 'filter' && route.savedId === f.id}
            onClick={() => onNavigate({ kind: 'filter', query: f.query, savedId: f.id })}
            icon={<FilterIcon size={16} className={EXTRA_META.filter.color} />}
            label={f.name}
          />
        ))}
        {savedFilters.length === 0 && (
          <Item
            id="filter:new"
            active={route.kind === 'filter' && !route.savedId}
            onClick={() => onNavigate({ kind: 'filter', query: '' })}
            icon={<FilterIcon size={16} className={EXTRA_META.filter.color} />}
            label={t('filter.new')}
          />
        )}
      </div>

      {modules.some((m) => !m.area) && (
        <div className="space-y-0.5" aria-label={t('sidebar.modules')} role="group">
          {modules.filter((m) => !m.area).map((m) => (
            <Item
              key={m.id}
              id={`module:${m.id}`}
              active={route.kind === 'module' && route.id === m.id}
              onClick={() => onNavigate({ kind: 'module', id: m.id })}
              icon={<ModuleIcon module={m} className="text-amber-700 dark:text-amber-400" />}
              label={moduleTitle(m)}
            />
          ))}
        </div>
      )}

      {AREAS.map((area) => {
        const areaProjects = projects.filter((p) => p.visibility === area.id && p.status !== 'done');
        const hasTasks = tasks.some((t) => t.visibility === area.id && isOpen(t));
        if (!areaProjects.length && !hasTasks) return null;
        return (
          <div key={area.id} className="space-y-0.5">
            <div className="group flex items-center">
              <div className="flex-1">
                <Item
                  id={`area:${area.id}`}
                  active={route.kind === 'area' && route.area === area.id}
                  onClick={() => onNavigate({ kind: 'area', area: area.id })}
                  icon={<Box size={16} className="text-zinc-400" />}
                  label={area.label}
                />
              </div>
              <button
                type="button"
                disabled={!online}
                title={online ? t('sidebar.newProject') : t('toast.offline')}
                onClick={() => online && onNewProject(area.id)}
                className="icon-btn opacity-60 disabled:opacity-20 md:opacity-0 md:group-hover:opacity-60"
              >
                <Plus size={15} />
              </button>
            </div>
            {modules
              .filter((m) => m.area === area.id)
              .map((m) => (
                <Item
                  key={m.id}
                  id={`module:${m.id}`}
                  active={route.kind === 'module' && route.id === m.id}
                  onClick={() => onNavigate({ kind: 'module', id: m.id })}
                  icon={<ModuleIcon module={m} className={area.id === 'work' ? 'text-sky-600' : 'text-emerald-600'} />}
                  label={moduleTitle(m)}
                />
              ))}
            {sortForSidebar(areaProjects).map((p) => {
              const open = tasks.filter((t) => projectId(t) === p.id && isOpen(t)).length;
              return (
                <Item
                  key={p.id}
                  id={`project:${p.id}`}
                  active={route.kind === 'project' && route.id === p.id}
                  onClick={() => onNavigate({ kind: 'project', id: p.id })}
                  icon={<ProgressRing done={0} total={open} />}
                  label={radarTitle(p, projectTitle)}
                  count={open || undefined}
                />
              );
            })}
          </div>
        );
      })}
      <div className="mt-auto flex flex-col gap-2 px-2.5">
        <SyncIndicator onOpenConflicts={onOpenConflicts} />
        <div className="flex items-center justify-between">
          {user ? <p className="text-xs text-zinc-400">{t('sidebar.loggedInAs', { user })}</p> : <div />}
          <button
            type="button"
            onClick={onOpenSettings}
            className="icon-btn text-zinc-400 hover:text-zinc-600 max-md:hidden dark:hover:text-zinc-200"
            title={t('sidebar.settings')}
            aria-label={t('sidebar.settings')}
          >
            <Settings size={16} />
          </button>
        </div>
      </div>
    </nav>
  );
}
