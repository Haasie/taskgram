import { SortableContext, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { useDroppable } from '@dnd-kit/core';
import { Moon, Tag } from 'lucide-react';
import { t, useLang } from '../i18n/index.js';
import { useMemo, useState, type ReactNode } from 'react';
import type { Section } from '../lib/lists';

type Props = {
  header: ReactNode;
  sections: Section[];
  showProject?: boolean;
  showWhen?: boolean;
  emptyText: string;
  /** Verberg secties zonder taken (Gepland: geen rij lege dagen). */
  hideEmptySections?: boolean;
  children?: ReactNode;
  /** Extra inhoud boven de taken van een sectie (Gepland: afspraken); null = niets. */
  sectionExtra?: (key: string) => ReactNode;
  renderRow: (task: Section['tasks'][number], opts: { showProject: boolean; showWhen: boolean }) => ReactNode;
};

function SectionBlock({ section, children }: { section: Section; children: ReactNode }) {
  const { setNodeRef, isOver } = useDroppable({ id: `section:${section.key}`, data: { section: section.key } });
  if (!section.title) return <div ref={setNodeRef}>{children}</div>;
  return (
    <section ref={setNodeRef} className={`mt-7 rounded-xl ${isOver ? 'bg-sky-50 dark:bg-sky-950/30' : ''}`}>
      <h3 className="mb-1 flex items-center gap-1.5 px-0.5 text-[13px] font-semibold text-zinc-500 dark:text-zinc-400">
        {section.tone === 'evening' && <Moon size={13} className="fill-sky-600 text-sky-600 dark:fill-sky-400 dark:text-sky-400" />}
        {section.title}
      </h3>
      {children}
    </section>
  );
}

export function ListView({ header, sections, showProject = false, showWhen = false, emptyText, hideEmptySections = false, children, sectionExtra, renderRow }: Props) {
  useLang();
  const [tag, setTag] = useState<string | null>(null);
  const [showTags, setShowTags] = useState(false);

  const tags = useMemo(() => {
    const counts = new Map<string, number>();
    for (const s of sections) for (const t of s.tasks) for (const tg of t.tags) counts.set(tg, (counts.get(tg) ?? 0) + 1);
    return [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 12).map(([t]) => t);
  }, [sections]);

  const visible = tag ? sections.map((s) => ({ ...s, tasks: s.tasks.filter((t) => t.tags.includes(tag)) })) : sections;
  const total = visible.reduce((n, s) => n + s.tasks.length, 0);

  return (
    <div className="mx-auto w-full max-w-3xl px-5 pb-[calc(var(--tabbar-space)+2rem)] pt-2 sm:px-10 md:pb-32 md:pt-14">
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">{header}</div>
        {tags.length > 1 && (
          <button
            type="button"
            onClick={() => (showTags && setTag(null), setShowTags(!showTags))}
            aria-pressed={showTags || !!tag}
            aria-label={t('list.filterTags')}
            title={t('list.filterTags')}
            className={`icon-btn mt-1 shrink-0 rounded-full ${showTags || tag ? 'bg-sky-100 text-sky-600 dark:bg-sky-900/50 dark:text-sky-300' : 'text-zinc-400'}`}
          >
            <Tag size={17} />
          </button>
        )}
      </div>
      {tags.length > 1 && (showTags || tag) && (
        <div className="-mx-1 mb-3 flex gap-1.5 overflow-x-auto px-1 pb-1">
          {tags.map((t) => (
            <button key={t} type="button" onClick={() => setTag(tag === t ? null : t)} className={`chip shrink-0 ${tag === t ? '!bg-zinc-700 !text-white dark:!bg-zinc-200 dark:!text-zinc-900' : ''}`}>
              {t}
            </button>
          ))}
        </div>
      )}
      {children}
      {visible.map((section) => {
        const extra = sectionExtra?.(section.key) ?? null;
        if (section.tasks.length === 0 && !extra && (!section.title || hideEmptySections)) return null;
        return (
          <SectionBlock key={section.key} section={section}>
            {extra}
            <SortableContext items={section.tasks.map((t) => t.id)} strategy={verticalListSortingStrategy}>
              <ul className="-mx-2">{section.tasks.map((t) => renderRow(t, { showProject, showWhen }))}</ul>
            </SortableContext>
          </SectionBlock>
        );
      })}
      {total === 0 && !children && !visible.some((s) => sectionExtra?.(s.key)) && <p className="mt-16 text-center text-sm text-zinc-400">{emptyText}</p>}
    </div>
  );
}
