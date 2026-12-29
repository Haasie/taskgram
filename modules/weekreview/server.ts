import { Hono } from 'hono';
import { addDays, todayInZone } from '../../shared/dates.js';
import { completionDayInZone } from '../../shared/digest.js';
import { projectId } from '../../shared/taskFields.js';
import type { AuthEnv } from '../../server/auth.js';
import { toTask } from '../../server/mappers.js';
import type { ModuleContext } from '../../server/modules/routes.js';
import type { Activity } from './logic.js';

/** Alleen lezen: samenvatting van de afgeronde taken, want die heeft de browser niet allemaal. */
export function routes(ctx: ModuleContext) {
  const api = new Hono<AuthEnv>();

  api.get('/activity', async (c) => {
    const today = todayInZone(new Date(), ctx.timeZone);
    const weekStart = addDays(today, -6);
    const previousStart = addDays(today, -13);
    const out: Activity = { lastDone: {}, done: { week: 0, previous: 0 } };
    for (const raw of await ctx.pg.listTasks('done')) {
      const task = toTask(raw);
      const day = completionDayInZone(task, ctx.timeZone);
      if (!day) continue;
      if (day >= weekStart) out.done.week += 1;
      else if (day >= previousStart) out.done.previous += 1;
      const pid = projectId(task);
      if (pid && day > (out.lastDone[pid] ?? '')) out.lastDone[pid] = day;
    }
    return c.json(out);
  });

  return api;
}
