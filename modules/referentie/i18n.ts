import { useLang } from '../../src/i18n/index.js';

const nl = {
  title: 'Referentie',
  lede: 'Spiekbriefjes en naslag uit Postgram. Geef een document de tag {tag} en het staat hier.',
  refresh: '⟳ Ververs',
  refreshing: 'Laden…',
  search: 'Zoek in titel, tags en tekst…',
  searchAria: 'Zoek in naslag',
  filterTag: 'Filter op tag',
  all: 'Alles',
  loading: 'Naslag ophalen uit Postgram…',
  loadFailed: 'Postgram gaf geen naslag: {error}',
  offline: 'Offline: je ziet de laatst opgehaalde versie.',
  empty: 'Nog niets vastgepind. Geef een Postgram-document de tag {tag}.',
  noMatch: 'Niets gevonden voor deze zoekopdracht.',
  count: '{n} stukken',
  countOne: '1 stuk',
  updated: 'bijgewerkt {date}',
  emptyDoc: 'Dit document heeft geen tekst.',
  copy: 'Kopieer',
  copied: 'Gekopieerd',
  copyAria: 'Kopieer code'
};

const en: typeof nl = {
  title: 'Reference',
  lede: 'Cheat sheets and reference from Postgram. Give a document the tag {tag} and it shows up here.',
  refresh: '⟳ Refresh',
  refreshing: 'Loading…',
  search: 'Search titles, tags and text…',
  searchAria: 'Search reference',
  filterTag: 'Filter by tag',
  all: 'All',
  loading: 'Fetching reference from Postgram…',
  loadFailed: 'Postgram returned no reference: {error}',
  offline: 'Offline: showing the last fetched version.',
  empty: 'Nothing pinned yet. Give a Postgram document the tag {tag}.',
  noMatch: 'Nothing matches this search.',
  count: '{n} items',
  countOne: '1 item',
  updated: 'updated {date}',
  emptyDoc: 'This document has no text.',
  copy: 'Copy',
  copied: 'Copied',
  copyAria: 'Copy code'
};

type Key = keyof typeof nl;

/** Vertaalfunctie voor deze module; volgt de taalkeuze van Taskgram. */
export function useT() {
  const lang = useLang();
  const dict = lang === 'en' ? en : nl;
  const t = (key: Key, vars?: Record<string, string | number>) =>
    dict[key].replace(/\{(\w+)\}/g, (_, v: string) => String(vars?.[v] ?? `{${v}}`));
  return { t, lang, locale: lang === 'en' ? 'en-GB' : 'nl-NL' };
}
