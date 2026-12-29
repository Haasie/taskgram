export type Visibility = 'personal' | 'work' | 'shared';

export type TaskStatus =
  | 'inbox'
  | 'next'
  | 'active'
  | 'waiting'
  | 'scheduled'
  | 'someday'
  | 'done'
  | 'archived';

export type ChecklistItem = { id: string; text: string; done: boolean };

export type RecurrenceRule = (
  | { type: 'daily'; interval: number }
  | { type: 'weekly'; interval: number; weekdays: number[] }
  /** Dag 31 is in elke maand de laatste dag. */
  | { type: 'monthly'; interval: number; day: number }
  /** De nth (1–4, of -1 = laatste) weekdag van de maand. */
  | { type: 'monthly_weekday'; interval: number; nth: number; weekday: number }
  | { type: 'yearly'; interval: number; month: number; day: number }
  | { type: 'after_completion'; every: number; unit: 'day' | 'week' }
) & { /** Laatste dag waarop de taak nog mag terugkomen (YYYY-MM-DD). */ until?: string | null };

export type Task = {
  id: string;
  version: number;
  content: string;
  status: TaskStatus;
  visibility: Visibility;
  tags: string[];
  metadata: TaskMetadata;
  createdAt: string;
  updatedAt: string;
};

export type DelegationTarget =
  | 'auto'
  | 'kennis'
  | 'werk'
  | 'homelab'
  | 'mail'
  | 'financien'
  | 'assistant'
  | 'paseo'
  | 'antigravity'
  | 'claudecode';

export type DelegationMode = 'research' | 'prepare' | 'execute';

export type DelegationStatus = 'queued' | 'running' | 'needs_input' | 'review' | 'done' | 'failed';

export type TaskDelegation = {
  target: DelegationTarget;
  resolved_target?: string | null;
  mode: DelegationMode;
  status: DelegationStatus;
  project?: string | null;
  instruction?: string | null;
  url?: string | null;
  external_id?: string | null;
  workspace_id?: string | null;
  summary?: string | null;
  error?: string | null;
  queued_at?: string | null;
  started_at?: string | null;
  updated_at?: string | null;
  prev_status?: string | null;
};

/** Velden die deze app in Postgram-metadata gebruikt. Overige keys blijven onaangeroerd. */
export type TaskMetadata = {
  context?: string | null;
  due_date?: string | null;
  start_date?: string | null;
  evening?: boolean | null;
  checklist?: ChecklistItem[] | null;
  project_id?: string | null;
  sort_order?: number | null;
  completed_at?: string | null;
  recurrence?: RecurrenceRule | null;
  recurrence_parent_id?: string | null;
  recurrence_next_id?: string | null;
  reminder_time?: string | null;
  /** Vikunja-stijl prioriteit: 1 laag … 5 nu doen. */
  priority?: number | null;
  /** Voortgang in procenten (0–100, stappen van 10). */
  percent_done?: number | null;
  favorite?: boolean | null;
  /** Sinds wanneer de taak op Wachten staat (YYYY-MM-DD); de server houdt dit bij. */
  waiting_since?: string | null;
  /** Laatst nagelopen in de Weekreview (YYYY-MM-DD). */
  reviewed_at?: string | null;
  /** Delegatie aan MindRoom-agent of Paseo. */
  delegation?: TaskDelegation | null;
  [key: string]: unknown;
};

export type Project = {
  id: string;
  version: number;
  content: string;
  status: string | null;
  visibility: Visibility;
  tags: string[];
  metadata: Record<string, unknown>;
  updatedAt?: string;
};

export type LinkedEntity = {
  edgeId: string;
  relation: string;
  direction: 'outgoing' | 'incoming';
  entity: { id: string; type: string; content: string; tags: string[] } | null;
};

/** Relaties tussen taken (Postgram-edges), naar Vikunja's taakrelaties. */
export const TASK_RELATIONS = ['related_to', 'blocked_by', 'part_of', 'depends_on', 'duplicates'] as const;
export type TaskRelation = (typeof TASK_RELATIONS)[number];

export type SearchHit = { id: string; type: string; content: string; score: number };

/** Opgeslagen filter; `query` is de filterquery uit de URL. */
export type SavedFilter = { id: string; name: string; query: string };

/** Afspraak uit de privé-agenda, op één dag; tijden als HH:MM. */
export type AgendaItem = { title: string; calendar: string; allDay: boolean; start: string | null; end: string | null };
