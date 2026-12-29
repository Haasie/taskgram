import type { AgendaItem, LinkedEntity, Project, SearchHit, Task, TaskMetadata, TaskStatus, Visibility, SavedFilter } from '../../shared/types.js';
import type { RadarPatch } from '../../shared/radar.js';
import type { ModuleSettings, ModuleStates } from '../../modules/types.js';

export type ModulesInfo = { modules: ModuleStates; settings: Record<string, ModuleSettings> };

export type ProjectPatch = { content?: string; status?: 'active' | 'done' | 'archived'; metadata?: RadarPatch & { reviewed_at?: string | null } };

export type AuthInfo = { mode: 'password' | 'proxy' | 'oidc' | 'dev'; user: string | null; loginUrl: string | null };

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    /** Veldfouten van de server (bijv. bij ongeldige module-instellingen). */
    readonly issues?: Record<string, string>
  ) {
    super(message);
  }
}

export async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const res = await fetch(`/api${path}`, {
    method,
    credentials: 'same-origin',
    headers: {
      'x-requested-with': 'taskgram',
      ...(body !== undefined ? { 'content-type': 'application/json' } : {})
    },
    body: body !== undefined ? JSON.stringify(body) : undefined
  });
  if (res.redirected) {
    throw new ApiError(401, 'AUTH', 'Sessie verlopen');
  }
  const contentType = res.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) {
    throw new ApiError(401, 'AUTH', 'Sessie verlopen');
  }
  const payload = await res.json().catch(() => null);
  if (!res.ok) {
    const issues = payload?.error?.issues && !Array.isArray(payload.error.issues) ? (payload.error.issues as Record<string, string>) : undefined;
    throw new ApiError(res.status, payload?.error?.code ?? 'ERROR', payload?.error?.message ?? res.statusText, issues);
  }
  return payload as T;
}

export type TaskPatch = {
  content?: string;
  status?: TaskStatus;
  tags?: string[];
  visibility?: Visibility;
  metadata?: Partial<TaskMetadata>;
};

export type CreateTaskInput = TaskPatch & { content: string };

export const api = {
  me: () => request<{ user: string }>('GET', '/me'),
  authConfig: () => request<AuthInfo>('GET', '/auth/config'),
  login: (username: string, password: string) => request<{ user: string }>('POST', '/auth/login', { username, password }),
  logout: () => request<{ ok: true }>('POST', '/auth/logout', {}),
  tasks: () => request<{ items: Task[] }>('GET', '/tasks').then((r) => r.items),
  getTask: (id: string) => request<{ task: Task }>('GET', `/tasks/${id}`).then((r) => r.task),
  logbook: (offset: number) => request<{ items: Task[]; total: number }>('GET', `/logbook?offset=${offset}`),
  searchLogbook: (query: string) => request<{ items: Task[] }>('POST', '/logbook/search', { query }).then((r) => r.items),
  filters: () => request<{ items: SavedFilter[] }>('GET', '/filters').then((r) => r.items),
  putFilter: ({ id, name, query }: SavedFilter) => request<unknown>('PUT', `/filters/${id}`, { name, query }),
  deleteFilter: (id: string) => request<unknown>('DELETE', `/filters/${id}`),
  createTask: (body: CreateTaskInput) =>
    request<{ task: Task }>('POST', '/tasks', body).then((r) => r.task),
  updateTask: (id: string, version: number, patch: TaskPatch) =>
    request<{ task: Task }>('PATCH', `/tasks/${id}`, { version, ...patch }).then((r) => r.task),
  completeTask: (id: string, version: number, completed_on?: string) =>
    request<{ task: Task; next: Task | null; warning?: string }>('POST', `/tasks/${id}/complete`, {
      version,
      ...(completed_on ? { completed_on } : {})
    }),
  reopenTask: (id: string, version: number) =>
    request<{ task: Task; removedNextId: string | null }>('POST', `/tasks/${id}/reopen`, { version }),
  deleteTask: (id: string, version: number) => request<unknown>('DELETE', `/tasks/${id}?version=${version}`),
  links: (id: string) => request<{ links: LinkedEntity[] }>('GET', `/tasks/${id}/links`).then((r) => r.links),
  addLink: (id: string, targetId: string, relation = 'related_to') =>
    request<unknown>('POST', `/tasks/${id}/links`, { target_id: targetId, relation }),
  removeLink: (id: string, edgeId: string) => request<unknown>('DELETE', `/tasks/${id}/links/${edgeId}`),
  search: (query: string) => request<{ hits: SearchHit[] }>('POST', '/search', { query }).then((r) => r.hits),
  projects: () => request<{ items: Project[] }>('GET', '/projects').then((r) => r.items),
  createProject: (content: string, visibility: Visibility) =>
    request<{ project: Project }>('POST', '/projects', { content, visibility }).then((r) => r.project),
  updateProject: (id: string, version: number, patch: ProjectPatch) =>
    request<{ project: Project }>('PATCH', `/projects/${id}`, { version, ...patch }).then((r) => r.project),
  copyProject: (id: string, body: { name: string; start_date: string; include_done: boolean }) =>
    request<{ project: Project; copied: number; failed: number }>('POST', `/projects/${id}/copy`, body),
  calendar: (from: string, days: number) =>
    request<{ configured: boolean; failed: number; days: Record<string, AgendaItem[]> }>('GET', `/calendar?from=${from}&days=${days}`),
  pushConfig: () => request<{ enabled: boolean; publicKey: string | null; settings: { digestEnabled: boolean; digestTime: string; eveningEnabled?: boolean; eveningTime?: string } }>('GET', '/push/config'),
  subscribePush: (sub: { endpoint: string; keys: { p256dh: string; auth: string }; label?: string | null }) =>
    request<{ id: string }>('POST', '/push/subscriptions', sub),
  unsubscribePush: (endpoint: string) => request<{ ok: true }>('DELETE', '/push/subscriptions', { endpoint }),
  savePushSettings: (settings: { digestEnabled?: boolean; digestTime?: string; eveningEnabled?: boolean; eveningTime?: string; language?: 'nl' | 'en' }) =>
    request<{ settings: { digestEnabled: boolean; digestTime: string; eveningEnabled?: boolean; eveningTime?: string; language?: 'nl' | 'en' } }>('PUT', '/push/settings', settings),
  testPush: (endpoint: string) => request<{ ok: true }>('POST', '/push/test', { endpoint }),
  scheduleFocusPush: (body: { endpoint: string; endsAt: number; title: string; lang: 'nl' | 'en' }) =>
    request<{ scheduled: boolean }>('PUT', '/push/focus', body),
  cancelFocusPush: (endpoint: string) => request<{ ok: true }>('DELETE', '/push/focus', { endpoint }),
  aiStatus: () => request<{ breakdown: boolean }>('GET', '/ai/status'),
  breakdown: (title: string, lang: 'nl' | 'en') => request<{ steps: string[] }>('POST', '/ai/breakdown', { title, lang }),
  modules: () => request<ModulesInfo>('GET', '/modules'),
  setModuleEnabled: (id: string, enabled: boolean) =>
    request<{ modules: ModuleStates }>('PUT', `/modules/${id}`, { enabled }).then((r) => r.modules),
  setModuleSettings: (id: string, values: ModuleSettings, reset: string[] = []) =>
    request<{ settings: ModuleSettings }>('PUT', `/modules/${id}/settings`, { values, reset }).then((r) => r.settings)
};
