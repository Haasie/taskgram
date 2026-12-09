import { z } from 'zod';

/**
 * Classificeert een ingesproken gedachte: taak, herinnering, afspraak of notitie, met titel, datum en werk/privé.
 * Alleen de tekst van de capture gaat naar Mistral; geen andere taken, notities of context.
 * Zonder MISTRAL_API_KEY bestaat de classifier niet en blijft een capture gewoon in de inbox.
 */
export const KINDS = ['task', 'reminder', 'event', 'note'] as const;
export type Kind = (typeof KINDS)[number];

export type Classification = {
  kind: Kind;
  title: string;
  date: string | null;
  time: string | null;
  deadline: boolean;
  area: 'work' | 'personal';
  confidence: number;
};
export type ClassifyResult = Classification | { error: string };
export type Classifier = (text: string, today: string, weekday: string) => Promise<ClassifyResult>;

const DEFAULT_MODEL = 'ministral-8b-latest';
const DEFAULT_BASE = 'https://api.mistral.ai/v1';
export const TEXT_MAX = 2000;
const TITLE_MAX = 140;

const isoDate = /^\d{4}-\d{2}-\d{2}$/;
const hhmm = /^([01]\d|2[0-3]):[0-5]\d$/;

const Raw = z.object({
  kind: z.string(),
  title: z.string(),
  date: z.string().nullish(),
  time: z.string().nullish(),
  // Geen coerce: "false" als tekst zou anders true worden.
  deadline: z.unknown().optional(),
  area: z.string().nullish(),
  confidence: z.coerce.number().nullish()
});

export const modelOf = (env: Record<string, string | undefined>): string => env.CAPTURE_MODEL?.trim() || DEFAULT_MODEL;

function system(today: string, weekday: string) {
  return [
    'You sort short voice notes that one person dictated to capture a thought. The notes are usually Dutch and transcribed by speech recognition, so expect small errors.',
    `Today is ${weekday} ${today} (Europe/Amsterdam).`,
    'Choose kind: "task" (something to do, no fixed moment), "reminder" (something to do at a specific day or time, e.g. "herinner me", "om 15 uur"),',
    '"event" (an appointment or meeting with others at a moment), "note" (an idea, thought or fact to keep, nothing to do).',
    'title: the core in Dutch, short and starting with a verb for task/reminder, without filler like "ik moet" or "herinner me eraan". At most 12 words.',
    'date: ISO date (YYYY-MM-DD) when a day is mentioned ("morgen", "vrijdag", "volgende week dinsdag", "15 januari"), resolved from today; otherwise null.',
    'time: HH:MM when a time is mentioned, otherwise null. deadline: true when the date is a deadline ("voor", "uiterlijk", "deadline"), false otherwise.',
    'area: "work" for work matters (inspections, NVWA, Cbw, NIS2, Wwke, colleagues, toezicht, meetings at work), otherwise "personal".',
    'confidence: 0 to 1, how sure you are about kind and date together.',
    'Reply with JSON only: {"kind":"task","title":"...","date":null,"time":null,"deadline":false,"area":"personal","confidence":0.9}.'
  ].join(' ');
}

/** Opschonen en begrenzen: wat niet klopt wordt null, nooit een gok. */
export function normalize(raw: z.infer<typeof Raw>, today: string): Classification | null {
  const kind = (KINDS as readonly string[]).includes(raw.kind) ? (raw.kind as Kind) : null;
  const title = raw.title.replace(/\s+/g, ' ').trim().replace(/[.]+$/, '').slice(0, TITLE_MAX);
  if (!kind || !title) return null;
  let date = raw.date && isoDate.test(raw.date) && !Number.isNaN(Date.parse(raw.date)) ? raw.date : null;
  // Een datum ver in het verleden of meer dan een jaar vooruit is vrijwel zeker een misverstand.
  if (date) {
    const days = (Date.parse(date) - Date.parse(today)) / 86_400_000;
    if (days < -1 || days > 400) date = null;
  }
  const time = raw.time && hhmm.test(raw.time) ? raw.time : null;
  const confidence = Math.max(0, Math.min(1, Number.isFinite(raw.confidence) ? Number(raw.confidence) : 0.5));
  return {
    kind,
    title: title.charAt(0).toUpperCase() + title.slice(1),
    date,
    time,
    deadline: (raw.deadline === true || raw.deadline === 'true') && date !== null,
    area: raw.area === 'work' ? 'work' : 'personal',
    confidence
  };
}

export function createClassifier(env: Record<string, string | undefined>, fetchImpl: typeof fetch = fetch): Classifier | null {
  const key = env.MISTRAL_API_KEY?.trim();
  if (!key) return null;
  const model = modelOf(env);
  const base = (env.MISTRAL_BASE_URL?.trim() || DEFAULT_BASE).replace(/\/$/, '');

  const fail = (why: string): { error: string } => {
    // Alleen een korte reden: nooit de tekst, de sleutel of de ruwe body.
    console.error(`[capture] classificeren mislukt: ${why}`);
    return { error: why };
  };

  return async (text, today, weekday) => {
    try {
      const res = await fetchImpl(`${base}/chat/completions`, {
        method: 'POST',
        headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify({
          model,
          temperature: 0,
          max_tokens: 300,
          response_format: { type: 'json_object' },
          messages: [
            { role: 'system', content: system(today, weekday) },
            { role: 'user', content: text.slice(0, TEXT_MAX) }
          ]
        }),
        signal: AbortSignal.timeout(30_000)
      });
      if (!res.ok) return fail(`HTTP ${res.status}`);
      const data = (await res.json()) as { choices?: { message?: { content?: unknown } }[] };
      const content = data.choices?.[0]?.message?.content;
      if (typeof content !== 'string') return fail('geen tekst in antwoord');
      let json: unknown;
      try {
        json = JSON.parse(content);
      } catch {
        return fail('geen geldige JSON');
      }
      const parsed = Raw.safeParse(json);
      if (!parsed.success) return fail('antwoord past niet in schema');
      return normalize(parsed.data, today) ?? fail('onbruikbare classificatie');
    } catch (err) {
      return fail(err instanceof Error ? err.name : 'onbekend');
    }
  };
}
