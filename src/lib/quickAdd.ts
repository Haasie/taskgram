import { addDays, parseISODate } from '../../shared/dates.js';
import { firstOccurrence } from '../../shared/recurrence.js';
import type { RecurrenceRule } from '../../shared/types.js';
import type { WhenChoice } from './when';

/**
 * Vikunja-achtige "Quick Add Magic": haalt labels, project, prioriteit en datums uit de titel.
 *   *tag  *"twee woorden"   +project  +"Mijn project"   !1 … !5
 *   aan het eind: vandaag/today, vanavond/tonight, morgen/tomorrow, ooit/someday, maandag/monday …, 2026-11-03
 *   herhaling aan het eind: "elke dag", "elke ma en do", "elke 2 weken", "elke eerste maandag", "elk jaar", "every weekday"
 *   deadline aan het eind: "due 2026-11-03", "deadline morgen", "uiterlijk vrijdag"
 */
export type QuickAddResult = {
  title: string;
  tags: string[];
  projectId: string | null;
  priority: number | null;
  when: WhenChoice | null;
  due: string | null;
  recurrence: RecurrenceRule | null;
};

type ProjectRef = { id: string; title: string };

const WEEKDAYS: Record<string, number> = {
  sunday: 0, monday: 1, tuesday: 2, wednesday: 3, thursday: 4, friday: 5, saturday: 6,
  zondag: 0, maandag: 1, dinsdag: 2, woensdag: 3, donderdag: 4, vrijdag: 5, zaterdag: 6
};

const DAY_WORDS: Record<string, (today: string) => WhenChoice> = {
  today: () => ({ kind: 'today' }),
  vandaag: () => ({ kind: 'today' }),
  tonight: () => ({ kind: 'evening' }),
  vanavond: () => ({ kind: 'evening' }),
  tomorrow: (today) => ({ kind: 'date', date: addDays(today, 1) }),
  morgen: (today) => ({ kind: 'date', date: addDays(today, 1) }),
  someday: () => ({ kind: 'someday' }),
  ooit: () => ({ kind: 'someday' }),
  'next week': (today) => ({ kind: 'date', date: addDays(today, 7) }),
  'volgende week': (today) => ({ kind: 'date', date: addDays(today, 7) })
};

const DEADLINE_WORDS = ['due', 'deadline', 'uiterlijk', 'voor'];

function nextWeekday(today: string, weekday: number): string {
  const current = parseISODate(today).getDay();
  const delta = ((weekday - current + 7) % 7) || 7;
  return addDays(today, delta);
}

/** Datumwoord → ISO-datum (voor deadlines); 'today'/'tonight' tellen als vandaag. */
function dateOf(word: string, today: string): string | null {
  const w = word.toLowerCase();
  if (/^\d{4}-\d{2}-\d{2}$/.test(w)) return w;
  if (w in WEEKDAYS) return nextWeekday(today, WEEKDAYS[w]!);
  const choice = DAY_WORDS[w]?.(today);
  if (!choice) return null;
  if (choice.kind === 'date') return choice.date;
  if (choice.kind === 'today' || choice.kind === 'evening') return today;
  return null;
}

function whenOf(word: string, today: string): WhenChoice | null {
  const w = word.toLowerCase();
  if (w in DAY_WORDS) return DAY_WORDS[w]!(today);
  const date = dateOf(w, today);
  return date ? (date <= today ? { kind: 'today' } : { kind: 'date', date }) : null;
}

const DATE_PATTERN = `\\d{4}-\\d{2}-\\d{2}|next week|volgende week|${[...Object.keys(DAY_WORDS), ...Object.keys(WEEKDAYS)]
  .filter((w) => !w.includes(' '))
  .join('|')}`;

// ---------- Herhaling ----------

const SHORT_WEEKDAYS: Record<string, number> = { zo: 0, ma: 1, di: 2, wo: 3, do: 4, vr: 5, za: 6, sun: 0, mon: 1, tue: 2, wed: 3, thu: 4, fri: 5, sat: 6 };
const REPEAT_DAYS: Record<string, number> = { ...SHORT_WEEKDAYS, ...WEEKDAYS };
const DAY_NAME = Object.keys(REPEAT_DAYS).sort((a, b) => b.length - a.length).join('|');
const NTH: Record<string, number> = { eerste: 1, tweede: 2, derde: 3, vierde: 4, laatste: -1, first: 1, second: 2, third: 3, fourth: 4, last: -1 };
const UNITS: Record<string, 'day' | 'week' | 'month' | 'year'> = {
  dag: 'day', dagen: 'day', day: 'day', days: 'day', week: 'week', weken: 'week', weeks: 'week',
  maand: 'month', maanden: 'month', month: 'month', months: 'month', jaar: 'year', year: 'year', years: 'year'
};
const REPEAT_RE = new RegExp(
  `\\s(?:elke?|iedere?|every)\\s+(?:` +
    `(?<work>werkdag|weekday)|` +
    `(?<nth>${Object.keys(NTH).join('|')})\\s+(?<nthDay>dag|day|${DAY_NAME})(?:\\s+(?:van de maand|of the month))?|` +
    `(?:(?<n>\\d{1,2})\\s+)?(?<unit>${Object.keys(UNITS).sort((a, b) => b.length - a.length).join('|')})|` +
    `(?<days>(?:${DAY_NAME})(?:(?:\\s*,\\s*|\\s+(?:en|and)\\s+)(?:${DAY_NAME}))*)` +
    `)\\s*$`,
  'i'
);
const MAX_INTERVAL = { day: 365, week: 52, month: 12, year: 10 };

/** Regel uit een treffer; "elke week/maand/jaar" volgt de dag van `anchor`. null = geen geldige herhaling. */
function ruleOf(g: Record<string, string | undefined>, anchor: string): RecurrenceRule | null {
  if (g.work) return { type: 'weekly', interval: 1, weekdays: [1, 2, 3, 4, 5] };
  if (g.nth) {
    const nth = NTH[g.nth.toLowerCase()]!;
    const weekday = REPEAT_DAYS[g.nthDay!.toLowerCase()];
    if (weekday !== undefined) return { type: 'monthly_weekday', interval: 1, nth, weekday };
    return nth === -1 ? { type: 'monthly', interval: 1, day: 31 } : nth === 1 ? { type: 'monthly', interval: 1, day: 1 } : null;
  }
  if (g.days) {
    const names = g.days.toLowerCase().split(/\s*,\s*|\s+(?:en|and)\s+/);
    return { type: 'weekly', interval: 1, weekdays: [...new Set(names.map((d) => REPEAT_DAYS[d]!))].sort((a, b) => a - b) };
  }
  const unit = UNITS[g.unit!.toLowerCase()]!;
  const interval = g.n ? Number(g.n) : 1;
  if (interval < 1 || interval > MAX_INTERVAL[unit]) return null;
  const d = parseISODate(anchor);
  if (unit === 'day') return { type: 'daily', interval };
  if (unit === 'week') return { type: 'weekly', interval, weekdays: [d.getDay()] };
  if (unit === 'month') return { type: 'monthly', interval, day: d.getDate() };
  return { type: 'yearly', interval, month: d.getMonth() + 1, day: d.getDate() };
}

const clean = (s: string) => s.replace(/\s{2,}/g, ' ').trim();

export function findProject(name: string, projects: ProjectRef[]): ProjectRef | null {
  const n = name.toLowerCase();
  return (
    projects.find((p) => p.title.toLowerCase() === n) ??
    projects.find((p) => p.title.toLowerCase().startsWith(n)) ??
    projects.find((p) => p.title.toLowerCase().split(/\s+/).some((word) => word.startsWith(n))) ??
    projects.find((p) => p.title.toLowerCase().replace(/\s+/g, '').startsWith(n.replace(/[-_]/g, ''))) ??
    null
  );
}

export function parseQuickAdd(input: string, opts: { today: string; projects: ProjectRef[] }): QuickAddResult {
  let text = ` ${input} `;
  const tags: string[] = [];
  let projectId: string | null = null;
  let priority: number | null = null;
  let when: WhenChoice | null = null;
  let due: string | null = null;
  let repeat: Record<string, string | undefined> | null = null;

  // Labels: *tag of *"twee woorden"
  text = text.replace(/(\s)\*(?:"([^"]+)"|([^\s"*]+))(?=\s)/g, (_m, sp: string, quoted?: string, bare?: string) => {
    const tag = (quoted ?? bare ?? '').trim();
    if (tag && !tags.includes(tag)) tags.push(tag);
    return sp;
  });

  // Project: +naam of +"naam met spaties"; onbekende projecten blijven in de titel staan.
  text = text.replace(/(\s)\+(?:"([^"]+)"|([^\s"+]+))(?=\s)/g, (m, sp: string, quoted?: string, bare?: string) => {
    if (projectId) return m;
    const hit = findProject((quoted ?? bare ?? '').trim(), opts.projects);
    if (!hit) return m;
    projectId = hit.id;
    return sp;
  });

  // Prioriteit: !1 … !5
  text = text.replace(/(\s)!([1-5])(?=\s)/g, (m, sp: string, n: string) => {
    if (priority !== null) return m;
    priority = Number(n);
    return sp;
  });

  // Datums alleen aan het eind van de titel, zodat "Nieuwe vandaag taak" gewoon een titel blijft.
  // "… deadline vrijdag morgen": eerst het laatste datumwoord (wanneer), dan de deadline-frase ervoor.
  const deadlineRe = new RegExp(`\\s(?:${DEADLINE_WORDS.join('|')}):?\\s+(${DATE_PATTERN})\\s*$`, 'i');
  const whenRe = new RegExp(`\\s(${DATE_PATTERN})\\s*$`, 'i');
  for (let i = 0; i < 3; i++) {
    // Eerst herhaling: in "elke maandag" is "maandag" geen losse datum.
    const rep: RegExpExecArray | null = repeat === null ? REPEAT_RE.exec(text) : null;
    if (rep?.groups && text.slice(0, rep.index).trim() && ruleOf(rep.groups, opts.today)) {
      repeat = rep.groups;
      text = text.slice(0, rep.index) + ' ';
      continue;
    }
    const dl: RegExpExecArray | null = due === null ? deadlineRe.exec(text) : null;
    const dlDate: string | null = dl ? dateOf(dl[1]!, opts.today) : null;
    if (dl && dlDate) {
      due = dlDate;
      text = text.slice(0, dl.index) + ' ';
      continue;
    }
    const wm: RegExpExecArray | null = when === null ? whenRe.exec(text) : null;
    const w: WhenChoice | null = wm ? whenOf(wm[1]!, opts.today) : null;
    if (wm && w) {
      when = w;
      text = text.slice(0, wm.index) + ' ';
      continue;
    }
    break;
  }

  let recurrence: RecurrenceRule | null = null;
  if (repeat) {
    const chosen = when as WhenChoice | null;
    recurrence = ruleOf(repeat, chosen?.kind === 'date' ? chosen.date : due ?? opts.today);
    // Zonder eigen datum begint de reeks op de eerstvolgende passende dag.
    if (recurrence && !when && !due) {
      const first = firstOccurrence(recurrence, opts.today);
      when = first <= opts.today ? { kind: 'today' } : { kind: 'date', date: first };
    }
  }

  return { title: clean(text), tags, projectId, priority, when, due, recurrence };
}
