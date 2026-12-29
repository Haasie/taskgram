import type { RecurrenceRule, Task } from './types.js';
import { addDays, daysBetween, parseISODate, toISODate } from './dates.js';
import { deadline, startDate } from './taskFields.js';

const NAMES = ['zo', 'ma', 'di', 'wo', 'do', 'vr', 'za'];
const NAMES_EN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const mondayIndex = (wd: number) => (wd + 6) % 7; // 0 = maandag

function ordinalEn(n: number): string {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0] || 'th');
}
const mondayOf = (iso: string) => addDays(iso, -mondayIndex(parseISODate(iso).getDay()));

const daysIn = (year: number, month: number) => new Date(year, month + 1, 0).getDate();

/** De nth weekdag (1–4, of -1 = laatste) van een maand; `month` mag buiten 0–11 vallen. */
function nthWeekday(year: number, month: number, nth: number, weekday: number): string {
  if (nth < 0) {
    const last = new Date(year, month + 1, 0);
    return addDays(toISODate(last), -((last.getDay() - weekday + 7) % 7));
  }
  const first = new Date(year, month, 1);
  return addDays(toISODate(first), ((weekday - first.getDay() + 7) % 7) + (nth - 1) * 7);
}

/** Eerste keer vanaf `today` (vandaag telt mee), voor een regel uit snelle invoer. */
export function firstOccurrence(rule: RecurrenceRule, today: string): string {
  return rule.type === 'after_completion' ? today : nextOccurrence({ ...rule, interval: 1 }, null, addDays(today, -1));
}

export function nextOccurrence(rule: RecurrenceRule, anchor: string | null, completedOn: string): string {
  if (rule.type === 'after_completion') return addDays(completedOn, rule.every * (rule.unit === 'week' ? 7 : 1));
  const ref = anchor ?? completedOn;
  const base = ref > completedOn ? ref : completedOn;
  if (rule.type === 'daily') {
    const k = Math.floor(daysBetween(ref, base) / rule.interval) + 1;
    return addDays(ref, k * rule.interval);
  }
  if (rule.type === 'weekly') {
    const days = [...new Set(rule.weekdays)].sort((a, b) => mondayIndex(a) - mondayIndex(b));
    const refWeek = mondayOf(ref);
    let week = mondayOf(base);
    for (let i = 0; i <= rule.interval + 1; i++) {
      if (Math.round(daysBetween(refWeek, week) / 7) % rule.interval === 0) {
        for (const wd of days) {
          const d = addDays(week, mondayIndex(wd));
          if (d > base) return d;
        }
      }
      week = addDays(week, 7);
    }
    throw new Error('weekly rule without weekdays');
  }
  const r = parseISODate(ref);
  const b = parseISODate(base);
  if (rule.type === 'yearly') {
    let y = b.getFullYear() - r.getFullYear();
    y -= y % rule.interval;
    for (;;) {
      const year = r.getFullYear() + y;
      const d = toISODate(new Date(year, rule.month - 1, Math.min(rule.day, daysIn(year, rule.month - 1))));
      if (d > base) return d;
      y += rule.interval;
    }
  }
  let m = (b.getFullYear() - r.getFullYear()) * 12 + (b.getMonth() - r.getMonth());
  m -= m % rule.interval;
  for (;;) {
    const month = r.getMonth() + m;
    const d =
      rule.type === 'monthly_weekday'
        ? nthWeekday(r.getFullYear(), month, rule.nth, rule.weekday)
        : toISODate(new Date(r.getFullYear(), month, Math.min(rule.day, daysIn(r.getFullYear(), month))));
    if (d > base) return d;
    m += rule.interval;
  }
}

const ORDINALS = { nl: ['eerste', 'tweede', 'derde', 'vierde'], en: ['first', 'second', 'third', 'fourth'] };
const LOCALES = { nl: 'nl-NL', en: 'en-GB' };
// 4 januari 1970 was een zondag.
const longWeekday = (wd: number, lang: 'nl' | 'en') => new Intl.DateTimeFormat(LOCALES[lang], { weekday: 'long' }).format(new Date(1970, 0, 4 + wd));

export function describeRule(rule: RecurrenceRule, lang: 'nl' | 'en' = 'nl'): string {
  const text = describeBase(rule, lang);
  if (!rule.until) return text;
  const until = new Intl.DateTimeFormat(LOCALES[lang], { day: 'numeric', month: 'short', year: 'numeric' }).format(parseISODate(rule.until));
  return `${text}, ${lang === 'en' ? 'until' : 't/m'} ${until}`;
}

function describeBase(rule: RecurrenceRule, lang: 'nl' | 'en'): string {
  if (rule.type === 'monthly_weekday' || (rule.type === 'monthly' && rule.day === 31)) {
    const every = lang === 'en' ? (rule.interval === 1 ? 'Every month' : `Every ${rule.interval} months`) : rule.interval === 1 ? 'Elke maand' : `Elke ${rule.interval} maanden`;
    const last = lang === 'en' ? 'last' : 'laatste';
    const which = rule.type === 'monthly' ? `${last} ${lang === 'en' ? 'day' : 'dag'}` : `${rule.nth < 0 ? last : ORDINALS[lang][rule.nth - 1]} ${longWeekday(rule.weekday, lang)}`;
    return `${every} ${lang === 'en' ? 'on the' : 'op de'} ${which}`;
  }
  if (rule.type === 'yearly') {
    const every = lang === 'en' ? (rule.interval === 1 ? 'Every year' : `Every ${rule.interval} years`) : `Elk${rule.interval === 1 ? '' : `e ${rule.interval}`} jaar`;
    // Schrikkeljaar, zodat 29 februari ook als datum bestaat.
    const day = new Intl.DateTimeFormat(LOCALES[lang], { day: 'numeric', month: 'long' }).format(new Date(2024, rule.month - 1, rule.day));
    return `${every} ${lang === 'en' ? 'on' : 'op'} ${day}`;
  }
  const n = (count: number, one: string, many: string) => (count === 1 ? one : `${count} ${many}`);
  if (lang === 'en') {
    switch (rule.type) {
      case 'daily':
        return rule.interval === 1 ? 'Every day' : `Every ${rule.interval} days`;
      case 'weekly': {
        const days = [...new Set(rule.weekdays)]
          .sort((a, b) => mondayIndex(a) - mondayIndex(b))
          .map((d) => NAMES_EN[d])
          .join(', ');
        return `${rule.interval === 1 ? 'Every week' : `Every ${rule.interval} weeks`} on ${days}`;
      }
      case 'monthly':
        return `${rule.interval === 1 ? 'Every month' : `Every ${rule.interval} months`} on the ${ordinalEn(rule.day)}`;
      case 'after_completion':
        return `${rule.unit === 'week' ? (rule.every === 1 ? '1 week' : `${rule.every} weeks`) : (rule.every === 1 ? '1 day' : `${rule.every} days`)} after completion`;
    }
  }
  switch (rule.type) {
    case 'daily': return rule.interval === 1 ? 'Elke dag' : `Elke ${rule.interval} dagen`;
    case 'weekly': {
      const days = [...new Set(rule.weekdays)].sort((a, b) => mondayIndex(a) - mondayIndex(b)).map((d) => NAMES[d]).join(', ');
      return `${rule.interval === 1 ? 'Elke week' : `Elke ${rule.interval} weken`} op ${days}`;
    }
    case 'monthly': return `${rule.interval === 1 ? 'Elke maand' : `Elke ${rule.interval} maanden`} op de ${rule.day}e`;
    case 'after_completion': return `${rule.unit === 'week' ? n(rule.every, '1 week', 'weken') : n(rule.every, '1 dag', 'dagen')} na afronden`;
  }
}

/** Datums van de volgende keer, of null als de einddatum van de herhaling voorbij is. */
export function nextTaskDates(task: Task, completedOn: string): { start_date: string | null; due_date: string | null } | null {
  const rule = task.metadata.recurrence;
  if (!rule) throw new Error('task has no recurrence');
  const start = startDate(task);
  const due = deadline(task);
  const next = nextOccurrence(rule, start ?? due, completedOn);
  if (rule.until && next > rule.until) return null;
  if (start && due) return { start_date: next, due_date: addDays(next, daysBetween(start, due)) };
  if (due) return { start_date: null, due_date: next };
  return { start_date: next, due_date: null };
}
