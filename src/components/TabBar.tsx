import { CalendarDays, Inbox, LayoutList, Plus, Star } from 'lucide-react';
import type { ReactNode } from 'react';
import type { Task } from '../../shared/types.js';
import { countFor } from '../lib/lists';
import { ModuleIcon, useEnabledModules } from '../lib/modules';
import type { Route } from '../lib/useHashView';
import { t, useLang } from '../i18n/index.js';

/** Module die, als hij aan staat, een eigen tab krijgt. */
const PLANNING_MODULE = 'dagplanning';

type Tab = { key: string; label: string; icon: ReactNode; route: Route; active: boolean; badge?: number };

/** Routes die een eigen tab hebben: daar is geen terugknop nodig. */
export function isTabRoute(route: Route): boolean {
  return (
    route.kind === 'home' ||
    route.kind === 'today' ||
    route.kind === 'inbox' ||
    route.kind === 'upcoming' ||
    (route.kind === 'module' && route.id === PLANNING_MODULE)
  );
}

/**
 * Zwevende tabbalk in Liquid Glass-stijl (iOS 26): een glazen pil met de vaste bestemmingen
 * en daarnaast een losse, getinte knop voor een nieuwe taak. Alleen op mobiel.
 */
export function TabBar({ route, tasks, today, onNavigate, onNew, showNew }: {
  route: Route;
  tasks: Task[];
  today: string;
  onNavigate: (route: Route) => void;
  onNew: () => void;
  showNew: boolean;
}) {
  useLang();
  const planning = useEnabledModules().find((m) => m.id === PLANNING_MODULE);
  const inbox = countFor(tasks, 'inbox', today);

  const tabs: Tab[] = [
    { key: 'today', label: t('list.today'), icon: <Star size={22} />, route: { kind: 'today' }, active: route.kind === 'today' },
    ...(planning
      ? [{
          key: 'planning',
          label: t('tabs.planning'),
          icon: <ModuleIcon module={planning} size={22} />,
          route: { kind: 'module', id: planning.id } as Route,
          active: route.kind === 'module' && route.id === planning.id
        }]
      : []),
    { key: 'inbox', label: t('list.inbox'), icon: <Inbox size={22} />, route: { kind: 'inbox' }, active: route.kind === 'inbox', badge: inbox },
    { key: 'upcoming', label: t('list.upcoming'), icon: <CalendarDays size={22} />, route: { kind: 'upcoming' }, active: route.kind === 'upcoming' },
    // "Lijsten" is ook actief voor alles wat je vanuit het overzicht opent (projecten, filters, modules).
    { key: 'lists', label: t('app.lists'), icon: <LayoutList size={22} />, route: { kind: 'home' }, active: !isTabRoute(route) || route.kind === 'home' }
  ];

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-0 z-40 flex items-end gap-2.5 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
      <nav aria-label={t('tabs.label')} className="glass pointer-events-auto flex h-16 min-w-0 flex-1 items-stretch rounded-full p-1">
        {tabs.map((tab) => (
          <button
            key={tab.key}
            type="button"
            aria-current={tab.active ? 'page' : undefined}
            onClick={() => onNavigate(tab.route)}
            className={`relative flex min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded-full text-[10.5px] font-medium transition-colors active:scale-95 ${
              tab.active ? 'bg-black/[0.06] text-sky-600 dark:bg-white/10 dark:text-sky-400' : 'text-zinc-600 dark:text-zinc-300'
            }`}
          >
            <span className="relative">
              {tab.icon}
              {!!tab.badge && (
                <span aria-hidden="true" className="absolute -right-2.5 -top-1 min-w-[18px] rounded-full bg-sky-500 px-1 text-center text-[10px] leading-[18px] font-semibold text-white">
                  {tab.badge}
                </span>
              )}
            </span>
            <span className="max-w-full truncate px-0.5">{tab.label}</span>
          </button>
        ))}
      </nav>
      {showNew && (
        <button
          type="button"
          onClick={onNew}
          aria-label={t('task.newTask')}
          className="glass-tint pointer-events-auto grid size-16 shrink-0 place-items-center rounded-full text-white transition-transform active:scale-95"
        >
          <Plus size={28} strokeWidth={2.25} />
        </button>
      )}
    </div>
  );
}
