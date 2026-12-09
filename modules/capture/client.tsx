import '../_design';
import './capture.css';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { request } from '../../src/lib/api';
import type { ModuleViewProps } from '../types';
import type { Kind } from './classifier';
import { useT } from './i18n';

type Item = {
  id: string;
  version: number;
  title: string;
  raw: string;
  kind: Kind | null;
  check: boolean;
  pending: boolean;
  status: string;
  visibility: 'work' | 'personal' | 'shared';
  date: string | null;
  time: string | null;
  at: string;
};
type Recent = {
  ai: boolean;
  tag: string;
  last: { at: string; routed: number; notes: number; check: number } | null;
  items: Item[];
};

const KEY = ['module', 'capture', 'recent'];

const fmt = (iso: string, locale: string) =>
  new Date(iso).toLocaleString(locale, { weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

export default function CaptureView(_props: ModuleViewProps) {
  const i18n = useT();
  const { t } = i18n;
  const qc = useQueryClient();
  const q = useQuery({ queryKey: KEY, queryFn: () => request<Recent>('GET', '/modules/capture/recent'), refetchInterval: 60_000 });
  const run = useMutation({
    mutationFn: () => request('POST', '/modules/capture/run'),
    onSettled: () => qc.invalidateQueries({ queryKey: KEY })
  });
  const undo = useMutation({
    mutationFn: (it: Item) => request('POST', `/modules/capture/${it.id}/inbox`, { version: it.version }),
    onSettled: () => qc.invalidateQueries({ queryKey: KEY })
  });
  const data = q.data;
  const checks = data?.items.filter((i) => i.check && !i.pending).length ?? 0;
  const waiting = data?.items.filter((i) => i.pending).length ?? 0;

  return (
    <div className="ld">
      <div className="ld-wrap">
        <header className="ld-head">
          <div className="ld-top">
            <div>
              <div className="ld-label">{t('kicker')}</div>
              <h1 className="ld-h1">
                {t('title')}
                <span className="ld-cur" aria-hidden="true" />
              </h1>
              <p className="ld-sub">{t('lede')}</p>
            </div>
            <div className="ld-bar">
              <button className="ld-btn ld-sec ld-sm" type="button" onClick={() => run.mutate()} disabled={run.isPending}>
                {run.isPending ? t('running') : t('run')}
              </button>
            </div>
          </div>
          {data && !data.ai && (
            <p className="ld-meta" role="status">
              {t('noAi')}
            </p>
          )}
          {data?.last && (
            <p className="ld-meta" role="status">
              {t('last', { time: fmt(data.last.at, i18n.locale), routed: data.last.routed, notes: data.last.notes, check: data.last.check })}
            </p>
          )}
          {undo.isError && (
            <p className="ld-meta ld-error" role="alert">
              {t('undoFailed', { error: undo.error.message })}
            </p>
          )}
        </header>

        {q.isLoading ? (
          <div className="ld-empty">{t('loading')}</div>
        ) : q.isError ? (
          <div className="ld-empty ld-error" role="alert">
            {t('loadFailed', { error: q.error.message })}
          </div>
        ) : data ? (
          <main className="ld-main">
            <div className="ld-tiles" role="list" aria-label={t('tilesAria')}>
              <div className="ld-tile" role="listitem">
                <span className="ld-label">{t('tileAll')}</span>
                <b>{data.items.length}</b>
              </div>
              <div className="ld-tile" role="listitem">
                <span className="ld-label">{t('tileCheck')}</span>
                <b>{checks}</b>
              </div>
              <div className="ld-tile" role="listitem">
                <span className="ld-label">{t('tilePending')}</span>
                <b>{waiting}</b>
              </div>
            </div>
            {data.items.length === 0 ? (
              <div className="ld-empty">{t('empty', { tag: data.tag })}</div>
            ) : (
              <ul className="ld-list">
                {data.items.map((it) => (
                  <li key={it.id} className="ld-item cap-item">
                    <span className={`cap-kind${it.check || it.pending ? ' cap-check' : ''}`}>
                      {it.pending ? '…' : it.kind ? i18n.kind(it.kind) : '?'}
                    </span>
                    <div className="ld-t">
                      <span className="ld-title-static">{it.title}</span>
                      <div className="ld-meta">
                        {fmt(it.at, i18n.locale)}
                        {it.date && ` · ${it.date}`}
                        {it.time && ` ${it.time}`}
                        {` · ${it.visibility === 'work' ? t('work') : t('personal')}`}
                        {it.pending ? ` · ${t('pending')}` : it.check ? ` · ${t('check')}` : ''}
                      </div>
                      {it.raw && it.raw !== it.title && it.kind !== 'note' && (
                        <div className="ld-meta cap-raw">
                          {t('said')}: “{it.raw}”
                        </div>
                      )}
                    </div>
                    {!it.pending && it.kind !== 'note' && it.status !== 'inbox' && (
                      <button className="ld-btn ld-sec ld-sm" type="button" onClick={() => undo.mutate(it)} disabled={undo.isPending}>
                        {t('toInbox')}
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </main>
        ) : null}
      </div>
    </div>
  );
}
