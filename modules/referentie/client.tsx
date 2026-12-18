import '../_design';
import './referentie.css';
import { useQuery } from '@tanstack/react-query';
import { Fragment, useMemo, useState, type ReactNode } from 'react';
import { ApiError, request } from '../../src/lib/api';
import { queryClient } from '../../src/lib/queries';
import type { ModuleViewProps } from '../types';
import { useT } from './i18n';
import { DEFAULT_TAG, filterDocs, parseMarkdown, tagCounts, type Block, type Inline, type RefDoc } from './logic';

type I18n = ReturnType<typeof useT>;

// `meta.persist`: naslag is alleen-lezen en juist onderweg nodig, dus mag in de offline cache (zie persist.ts).
const useDocs = () =>
  useQuery({
    queryKey: ['module', 'referentie', 'docs'],
    queryFn: async () => {
      try {
        return await request<{ tag: string; items: RefDoc[] }>('GET', '/modules/referentie/docs');
      } catch (err) {
        // Elders uitgezet: de schakelaars opnieuw ophalen zodat de route verdwijnt.
        if (err instanceof ApiError && err.code === 'MODULE_DISABLED') void queryClient.invalidateQueries({ queryKey: ['modules'] });
        throw err;
      }
    },
    meta: { persist: true },
    retry: (count, err) => !(err instanceof ApiError && err.status < 500) && count < 1
  });

export default function ReferentieView({ settings }: ModuleViewProps) {
  const i18n = useT();
  const { t } = i18n;
  const q = useDocs();
  const [search, setSearch] = useState('');
  const [tag, setTag] = useState('');
  const [openId, setOpenId] = useState<string | null>(null);

  const docs = useMemo(() => q.data?.items ?? [], [q.data]);
  const pinTag = q.data?.tag ?? (typeof settings.tag === 'string' && settings.tag ? settings.tag : DEFAULT_TAG);
  const tags = useMemo(() => tagCounts(docs), [docs]);
  const shown = useMemo(() => filterDocs(docs, search, tag), [docs, search, tag]);
  // Eén treffer: meteen openklappen, dat is vrijwel altijd waar je naar zocht.
  const single = shown.length === 1 && (search.trim() !== '' || tag !== '') ? shown[0]!.id : null;
  const kicker = typeof settings.kicker === 'string' && settings.kicker ? settings.kicker : null;

  return (
    <div className="ld">
      <div className="ld-wrap">
        <header className="ld-head">
          <div className="ld-top">
            <div>
              {kicker && <div className="ld-label">{kicker}</div>}
              <h1 className="ld-h1">
                {t('title')}
                <span className="ld-cur" aria-hidden="true" />
              </h1>
              <p className="ld-sub">{t('lede', { tag: `#${pinTag}` })}</p>
            </div>
            <div className="ld-bar">
              <button className="ld-btn ld-sec ld-sm" type="button" onClick={() => q.refetch()} disabled={q.isFetching}>
                {q.isFetching ? t('refreshing') : t('refresh')}
              </button>
            </div>
          </div>
          {docs.length > 0 && (
            <>
              <input
                type="search"
                className="ld-search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={t('search')}
                aria-label={t('searchAria')}
              />
              {tags.length > 0 && (
                <div className="ld-chips" role="group" aria-label={t('filterTag')}>
                  <button type="button" className="ld-chip ld-all" aria-pressed={!tag} onClick={() => setTag('')}>
                    {t('all')}
                  </button>
                  {tags.map(({ tag: name, n }) => (
                    <button key={name} type="button" className="ld-chip rf-chip" aria-pressed={tag === name} onClick={() => setTag(tag === name ? '' : name)}>
                      {name} <span className="ld-data">{n}</span>
                    </button>
                  ))}
                </div>
              )}
            </>
          )}
        </header>

        {q.isError && q.data && (
          <p className="ld-meta rf-offline" role="status">
            {t('offline')}
          </p>
        )}

        {q.isLoading ? (
          <div className="ld-empty">{t('loading')}</div>
        ) : q.isError && !q.data ? (
          <div className="ld-empty ld-error" role="alert">
            {t('loadFailed', { error: q.error.message })}
          </div>
        ) : !docs.length ? (
          <div className="ld-empty">{t('empty', { tag: `#${pinTag}` })}</div>
        ) : (
          <main className="ld-main">
            <section className="ld-section" aria-label={t('title')}>
              <div className="ld-sh">
                <h2>{shown.length === 1 ? t('countOne') : t('count', { n: shown.length })}</h2>
              </div>
              {shown.length ? (
                <ul className="ld-list">
                  {shown.map((d) => (
                    <DocRow key={d.id} doc={d} open={openId === d.id || single === d.id} onToggle={() => setOpenId(openId === d.id ? null : d.id)} i18n={i18n} />
                  ))}
                </ul>
              ) : (
                <div className="ld-empty">{t('noMatch')}</div>
              )}
            </section>
          </main>
        )}
      </div>
    </div>
  );
}

function DocRow({ doc, open, onToggle, i18n }: { doc: RefDoc; open: boolean; onToggle: () => void; i18n: I18n }) {
  const { t } = i18n;
  const bodyId = `rf-body-${doc.id}`;
  const date = doc.updatedAt ? new Date(doc.updatedAt) : null;
  return (
    <li className="rf-item">
      <button type="button" className="rf-head" aria-expanded={open} aria-controls={bodyId} onClick={onToggle}>
        <svg className="rf-chev" data-open={open} viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
          <path d="m9 18 6-6-6-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        <span className="ld-t">
          <span className="ld-title-static">{doc.title}</span>
          <span className="ld-meta">
            {doc.tags.map((tag) => `#${tag}`).join(' ')}
            {doc.tags.length > 0 && date && !Number.isNaN(date.getTime()) ? ' · ' : ''}
            {date && !Number.isNaN(date.getTime()) ? t('updated', { date: date.toLocaleDateString(i18n.locale, { day: 'numeric', month: 'short', year: 'numeric' }) }) : ''}
          </span>
        </span>
      </button>
      {open && (
        <div id={bodyId} className="rf-body">
          {doc.body ? <Markdown src={doc.body} i18n={i18n} /> : <p className="ld-meta">{t('emptyDoc')}</p>}
        </div>
      )}
    </li>
  );
}

function Markdown({ src, i18n }: { src: string; i18n: I18n }) {
  const blocks = useMemo(() => parseMarkdown(src), [src]);
  return <div className="rf-md">{blocks.map((b, i) => renderBlock(b, i, i18n))}</div>;
}

function renderBlock(b: Block, key: number, i18n: I18n): ReactNode {
  switch (b.t) {
    case 'h': {
      // Koppen in een document zakken onder de h2 van de lijst.
      const Tag = (`h${Math.min(6, b.level + 2)}`) as 'h3' | 'h4' | 'h5' | 'h6';
      return <Tag key={key}>{inline(b.c)}</Tag>;
    }
    case 'p':
      return <p key={key}>{inline(b.c)}</p>;
    case 'quote':
      return <blockquote key={key}>{inline(b.c)}</blockquote>;
    case 'hr':
      return <hr key={key} />;
    case 'code':
      return <CodeBlock key={key} code={b.v} i18n={i18n} />;
    case 'list': {
      const items = b.items.map((it, k) => (
        <li key={k}>
          {it.checked !== null && <span className="rf-box" aria-hidden="true">{it.checked ? '☑' : '☐'} </span>}
          {inline(it.c)}
        </li>
      ));
      return b.ordered ? <ol key={key}>{items}</ol> : <ul key={key}>{items}</ul>;
    }
    case 'table':
      return (
        <div key={key} className="rf-table">
          <table>
            <thead>
              <tr>
                {b.head.map((c, k) => (
                  <th key={k}>{inline(c)}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {b.rows.map((r, k) => (
                <tr key={k}>
                  {r.map((c, j) => (
                    <td key={j}>{inline(c)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
  }
}

function inline(parts: Inline[]): ReactNode {
  return parts.map((p, i) => {
    switch (p.t) {
      case 'text':
        return <Fragment key={i}>{p.v}</Fragment>;
      case 'code':
        return <code key={i}>{p.v}</code>;
      case 'strong':
        return <strong key={i}>{inline(p.c)}</strong>;
      case 'em':
        return <em key={i}>{inline(p.c)}</em>;
      case 'link':
        return (
          <a key={i} href={p.href} target="_blank" rel="noreferrer">
            {inline(p.c)}
          </a>
        );
    }
  });
}

function CodeBlock({ code, i18n }: { code: string; i18n: I18n }) {
  const [copied, setCopied] = useState(false);
  const copy = () => {
    void navigator.clipboard?.writeText(code).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    });
  };
  return (
    <div className="rf-code">
      <pre>
        <code>{code}</code>
      </pre>
      <button type="button" className="ld-btn ld-sec ld-sm" onClick={copy} aria-label={i18n.t('copyAria')}>
        {copied ? i18n.t('copied') : i18n.t('copy')}
      </button>
    </div>
  );
}
