import { Hono } from 'hono';
import type { AuthEnv } from '../../server/auth.js';
import type { ModuleContext } from '../../server/modules/routes.js';
import { DEFAULT_TAG, docFromEntity, sortDocs } from './logic.js';

/** Alleen lezen: documenten met de pin-tag uit Postgram, omgezet naar titel + tekst. */
export function routes(ctx: ModuleContext) {
  const api = new Hono<AuthEnv>();
  // Per verzoek lezen: een andere tag in Instellingen → Modules werkt meteen.
  const pinTag = () => {
    const tag = ctx.settings().tag;
    return typeof tag === 'string' && tag.trim() ? tag.trim() : DEFAULT_TAG;
  };

  api.get('/docs', async (c) => {
    const tag = pinTag();
    const items = await ctx.pg.listEntities('document', [tag]);
    return c.json({ tag, items: sortDocs(items.map((e) => docFromEntity(e, tag))) });
  });

  return api;
}
