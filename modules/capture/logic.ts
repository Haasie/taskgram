import type { RawEntity } from '../../server/postgram.js';
import type { Classification, Kind } from './classifier.js';

export const DEFAULT_TAG = 'capture';
export const NOTE_TAG = 'notitie';

/** Wat de module per capture in metadata.capture bewaart; `processed_at` voorkomt dubbel verwerken. */
export type CaptureMeta = {
  processed_at: string;
  kind: Kind | null;
  confidence: number | null;
  raw: string;
  /** true = bleef in de inbox omdat de AI het niet zeker wist of faalde: zelf kijken. */
  check: boolean;
  note_id?: string | null;
  reason?: string;
};

export type Settings = { tag: string; minConfidence: number; maxPerRun: number };

export function readSettings(raw: Record<string, unknown>): Settings {
  const tag = typeof raw.tag === 'string' && raw.tag.trim() ? raw.tag.trim() : DEFAULT_TAG;
  const minConfidence = typeof raw.minConfidence === 'number' ? Math.max(0, Math.min(1, raw.minConfidence)) : 0.6;
  const maxPerRun = typeof raw.maxPerRun === 'number' ? Math.max(1, Math.min(25, Math.round(raw.maxPerRun))) : 10;
  return { tag, minConfidence, maxPerRun };
}

export const captureOf = (e: RawEntity): CaptureMeta | null => {
  const c = e.metadata?.capture;
  return c && typeof c === 'object' && typeof (c as CaptureMeta).processed_at === 'string' ? (c as CaptureMeta) : null;
};

/** Nog niet verwerkt, in de inbox, met de capture-tag en met tekst. */
export const isPending = (e: RawEntity, tag: string): boolean =>
  e.type === 'task' && e.status === 'inbox' && e.tags.includes(tag) && !captureOf(e) && !!e.content?.trim();

export type Plan =
  | { action: 'keep'; patch: { metadata: { capture: CaptureMeta } } }
  | { action: 'task'; patch: { content: string; status: 'next' | 'scheduled'; visibility: 'work' | 'personal'; metadata: Record<string, unknown> } }
  | {
      action: 'note';
      memory: { type: 'memory'; content: string; visibility: 'work' | 'personal'; tags: string[]; metadata: Record<string, unknown> };
      patch: { status: 'archived'; metadata: { capture: CaptureMeta } };
    };

const meta = (c: Classification | null, raw: string, now: string, check: boolean, reason?: string): CaptureMeta => ({
  processed_at: now,
  kind: c?.kind ?? null,
  confidence: c?.confidence ?? null,
  raw,
  check,
  ...(reason ? { reason } : {})
});

/** Wat er met een capture moet gebeuren. Puur: geen Postgram, geen klok behalve `today` en `now`. */
export function planFor(c: Classification | null, raw: string, today: string, now: string, s: Settings, reason?: string): Plan {
  if (!c) return { action: 'keep', patch: { metadata: { capture: meta(null, raw, now, true, reason ?? 'geen AI') } } };
  if (c.confidence < s.minConfidence) return { action: 'keep', patch: { metadata: { capture: meta(c, raw, now, true, 'onzeker') } } };

  // Titel bovenaan, de letterlijke tekst eronder: zo zie je altijd wat je echt zei.
  const content = c.title.toLowerCase() === raw.trim().toLowerCase() ? c.title : `${c.title}\n\n🎙 ${raw.trim()}`;

  if (c.kind === 'note') {
    return {
      action: 'note',
      memory: { type: 'memory', content, visibility: c.area, tags: [s.tag, NOTE_TAG], metadata: { source: 'capture', captured_at: now } },
      patch: { status: 'archived', metadata: { capture: meta(c, raw, now, false) } }
    };
  }

  // Herinnering of afspraak met alleen een tijd: dan is het vandaag.
  const date = c.date ?? (c.kind !== 'task' && c.time ? today : null);
  const metadata: Record<string, unknown> = { capture: meta(c, raw, now, false) };
  let status: 'next' | 'scheduled' = 'next';
  if (date && c.deadline) {
    metadata.due_date = date;
  } else if (date) {
    metadata.start_date = date;
    if (date > today) status = 'scheduled';
  }
  // reminder_time + datum = een echte push op dat moment (de scheduler van de core doet de rest).
  if (date && c.time && c.kind !== 'task') metadata.reminder_time = c.time;
  if (c.kind === 'event') metadata.agenda = { date, time: c.time };
  return { action: 'task', patch: { content, status, visibility: c.area, metadata } };
}

const WEEKDAYS = ['zondag', 'maandag', 'dinsdag', 'woensdag', 'donderdag', 'vrijdag', 'zaterdag'];
export const weekdayOf = (isoDay: string): string => WEEKDAYS[new Date(`${isoDay}T12:00:00Z`).getUTCDay()]!;
