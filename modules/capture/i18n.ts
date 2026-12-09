import { useLang } from '../../src/i18n/index.js';
import type { Kind } from './classifier';

const nl = {
  kicker: 'Postgram · spraak',
  title: 'Capture',
  lede: 'Wat je insprak, en waar het heen ging. Zat de AI ernaast, zet het dan terug in de inbox.',
  run: '⟳ Nu verwerken',
  running: 'Bezig…',
  loading: 'Captures ophalen…',
  loadFailed: 'Kon captures niet laden: {error}',
  noAi: 'Geen MISTRAL_API_KEY: captures blijven in de inbox staan tot je ze zelf sorteert.',
  last: 'Laatste ronde {time}: {routed} gesorteerd, {notes} notitie(s), {check} om te bekijken',
  empty: 'Nog geen captures deze week. Spreek iets in met de Shortcut (tag “{tag}”).',
  tilesAria: 'Captures deze week',
  tileAll: 'Deze week',
  tileCheck: 'Zelf bekijken',
  tilePending: 'Wacht',
  pending: 'wacht op verwerking',
  check: 'zelf bekijken',
  toInbox: 'Terug naar inbox',
  said: 'Gezegd',
  work: 'werk',
  personal: 'privé',
  undoFailed: 'Terugzetten mislukt: {error}'
};

const en: typeof nl = {
  kicker: 'Postgram · voice',
  title: 'Capture',
  lede: 'What you dictated, and where it went. If the AI got it wrong, send it back to the inbox.',
  run: '⟳ Process now',
  running: 'Working…',
  loading: 'Fetching captures…',
  loadFailed: 'Could not load captures: {error}',
  noAi: 'No MISTRAL_API_KEY: captures stay in the inbox until you sort them yourself.',
  last: 'Last run {time}: {routed} sorted, {notes} note(s), {check} to review',
  empty: 'No captures this week. Dictate something with the Shortcut (tag “{tag}”).',
  tilesAria: 'Captures this week',
  tileAll: 'This week',
  tileCheck: 'To review',
  tilePending: 'Waiting',
  pending: 'waiting to be processed',
  check: 'review',
  toInbox: 'Back to inbox',
  said: 'Said',
  work: 'work',
  personal: 'personal',
  undoFailed: 'Could not move back: {error}'
};

type Key = keyof typeof nl;

const KIND: Record<'nl' | 'en', Record<Kind, string>> = {
  nl: { task: 'Taak', reminder: 'Herinnering', event: 'Afspraak', note: 'Notitie' },
  en: { task: 'Task', reminder: 'Reminder', event: 'Appointment', note: 'Note' }
};

export function useT() {
  const lang = useLang();
  const dict = lang === 'en' ? en : nl;
  const t = (key: Key, vars?: Record<string, string | number>) =>
    dict[key].replace(/\{(\w+)\}/g, (_, v: string) => String(vars?.[v] ?? `{${v}}`));
  return { t, lang, kind: (k: Kind) => KIND[lang][k], locale: lang === 'en' ? 'en-GB' : 'nl-NL' };
}
