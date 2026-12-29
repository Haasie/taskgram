import type { AgendaItem } from '../../shared/types.js';
import { t } from '../i18n/index.js';

/** Afspraken van één dag, boven de taken in Gepland. Alleen lezen. */
export function DayAgenda({ items }: { items: AgendaItem[] }) {
  return (
    <ul className="mb-1 space-y-0.5 px-0.5 text-sm text-zinc-500 dark:text-zinc-400" aria-label={t('agenda.label')}>
      {items.map((e, i) => (
        <li key={i} className="flex gap-2 border-l-2 border-sky-300 pl-2 dark:border-sky-700" title={e.calendar}>
          <span className="w-[5.5rem] shrink-0 tabular-nums">{e.allDay ? t('agenda.allDay') : `${e.start}–${e.end}`}</span>
          <span className="min-w-0 break-words">{e.title}</span>
        </li>
      ))}
    </ul>
  );
}
