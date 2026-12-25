import type { Task, TaskDelegation } from './types.js';
import { normalizeDate, toISODate } from './dates.js';

export const startDate = (t: Task) => normalizeDate(t.metadata.start_date);
export const deadline = (t: Task) => normalizeDate(t.metadata.due_date);
export const projectId = (t: Task) => (typeof t.metadata.project_id === 'string' ? t.metadata.project_id : null);
export const isEvening = (t: Task) => t.metadata.evening === true;
export const checklist = (t: Task) => (Array.isArray(t.metadata.checklist) ? t.metadata.checklist : []);
export const sortOrder = (t: Task) =>
  typeof t.metadata.sort_order === 'number' ? t.metadata.sort_order : -Date.parse(t.createdAt) / 1000;
export const completedAt = (t: Task) =>
  typeof t.metadata.completed_at === 'string' ? t.metadata.completed_at : t.updatedAt;
export const priority = (t: Task) =>
  typeof t.metadata.priority === 'number' && t.metadata.priority >= 1 && t.metadata.priority <= 5 ? t.metadata.priority : 0;
export const percentDone = (t: Task) =>
  typeof t.metadata.percent_done === 'number' ? Math.max(0, Math.min(100, t.metadata.percent_done)) : 0;
export const isFavorite = (t: Task) => t.metadata.favorite === true;
export const isOpen = (t: Task) => t.status !== 'done' && t.status !== 'archived';
export function delegation(t: Task): TaskDelegation | null {
  const d = t.metadata.delegation;
  if (!d || typeof d !== 'object') return null;
  const obj = d as Partial<TaskDelegation>;
  if (typeof obj.target !== 'string' || typeof obj.status !== 'string') return null;
  return obj as TaskDelegation;
}

export function isToday(t: Task, today: string): boolean {
  if (!isOpen(t) || t.status === 'someday') return false;
  const start = startDate(t);
  const due = deadline(t);
  return (start !== null && start <= today) || (due !== null && due <= today);
}

/** Local calendar day of completion, or null when unknown/invalid (H7). */
export function completionDay(t: Task): string | null {
  const raw = completedAt(t);
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw;
  const ms = Date.parse(raw);
  return Number.isNaN(ms) ? null : toISODate(new Date(ms));
}
