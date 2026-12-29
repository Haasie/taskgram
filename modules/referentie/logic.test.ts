import { describe, expect, it } from 'vitest';
import { docFromEntity, filterDocs, parseInline, parseMarkdown, sortDocs, tagCounts, type RefDoc } from './logic';

const ent = (content: string | null, metadata: Record<string, unknown> | null = {}, tags = ['vastpinnen']) => ({
  id: 'x',
  content,
  visibility: 'personal' as const,
  tags,
  metadata,
  updated_at: '2026-12-01T00:00:00Z'
});

describe('docFromEntity', () => {
  it('neemt metadata.title en laat de inhoud heel', () => {
    expect(docFromEntity(ent('regel 1\nregel 2', { title: ' Titel ' }), 'vastpinnen')).toMatchObject({ title: 'Titel', body: 'regel 1\nregel 2', tags: [] });
  });
  it('anders de eerste regel zonder #, die dan uit de body valt', () => {
    expect(docFromEntity(ent('\n## Docker ##\r\n\r\nps -a', null, ['vastpinnen', 'ops']), 'vastpinnen')).toMatchObject({ title: 'Docker', body: 'ps -a', tags: ['ops'] });
  });
  it('kop gelijk aan metadata.title komt niet dubbel in de body; een andere kop blijft', () => {
    const meta = { title: 'Spiekbriefje prompts 2027' };
    expect(docFromEntity(ent('# Spiekbriefje Prompts 2027\n\n## Sjabloon', meta), 'vastpinnen').body).toBe('## Sjabloon');
    expect(docFromEntity(ent('# Iets anders\n\ntekst', meta), 'vastpinnen').body).toBe('# Iets anders\n\ntekst');
    expect(docFromEntity(ent('Spiekbriefje prompts 2027 is gewone tekst', meta), 'vastpinnen').body).toBe('Spiekbriefje prompts 2027 is gewone tekst');
  });
  it('leeg document krijgt een nette titel', () => {
    expect(docFromEntity(ent(null), 'vastpinnen')).toMatchObject({ title: 'Zonder titel', body: '', order: null });
  });
});

const d = (title: string, over: Partial<RefDoc> = {}): RefDoc => ({ id: title, title, body: '', tags: [], visibility: 'personal', order: null, updatedAt: '', ...over });

describe('sorteren, zoeken, tags', () => {
  it('order eerst, dan titel', () => {
    expect(sortDocs([d('b'), d('A'), d('z', { order: 2 }), d('y', { order: 1 })]).map((x) => x.title)).toEqual(['y', 'z', 'A', 'b']);
  });
  it('alle woorden, zonder hoofdletters of accenten, ook in body en tags', () => {
    const docs = [d('Café-regels', { body: 'Koffie om tien' }), d('Git', { tags: ['dev'], body: 'rebase' })];
    expect(filterDocs(docs, 'cafe TIEN').map((x) => x.title)).toEqual(['Café-regels']);
    expect(filterDocs(docs, 'dev').map((x) => x.title)).toEqual(['Git']);
    expect(filterDocs(docs, '', 'dev').map((x) => x.title)).toEqual(['Git']);
    expect(filterDocs(docs, 'koffie', 'dev')).toEqual([]);
  });
  it('telt tags', () => {
    expect(tagCounts([d('a', { tags: ['x', 'y'] }), d('b', { tags: ['y'] })])).toEqual([{ tag: 'y', n: 2 }, { tag: 'x', n: 1 }]);
  });
});

describe('Markdown', () => {
  it('inline: code, vet, cursief, veilige links', () => {
    expect(parseInline('**vet** en *schuin* met `a*b*c`')).toEqual([
      { t: 'strong', c: [{ t: 'text', v: 'vet' }] },
      { t: 'text', v: ' en ' },
      { t: 'em', c: [{ t: 'text', v: 'schuin' }] },
      { t: 'text', v: ' met ' },
      { t: 'code', v: 'a*b*c' }
    ]);
    expect(parseInline('[x](https://a.nl) [y](javascript:alert(1))')[0]).toEqual({ t: 'link', href: 'https://a.nl', c: [{ t: 'text', v: 'x' }] });
    expect(parseInline('[y](javascript:alert(1))').every((p) => p.t === 'text')).toBe(true);
    expect(parseInline('zie https://x.nl/a.')).toEqual([{ t: 'text', v: 'zie ' }, { t: 'link', href: 'https://x.nl/a', c: [{ t: 'text', v: 'https://x.nl/a' }] }, { t: 'text', v: '.' }]);
    expect(parseInline('snake_case_naam')).toEqual([{ t: 'text', v: 'snake_case_naam' }]);
  });

  it('blokken: koppen, lijsten, taken, code, citaat, tabel, lijn, alinea', () => {
    const md = [
      '# Kop',
      'tekst',
      'loopt door',
      '- een',
      '- [x] klaar',
      '1. eerste',
      '```sh',
      'ls | wc -l',
      '```',
      '> let op',
      '| Toets | Actie |',
      '|---|:--:|',
      '| `⌘K` | zoeken |',
      '| a |',
      '---',
      '<b>geen html</b>'
    ].join('\n');
    const blocks = parseMarkdown(md);
    expect(blocks.map((b) => b.t)).toEqual(['h', 'p', 'list', 'list', 'code', 'quote', 'table', 'hr', 'p']);
    expect(blocks[1]).toEqual({ t: 'p', c: [{ t: 'text', v: 'tekst\nloopt door' }] });
    expect(blocks[2]).toMatchObject({ ordered: false, items: [{ checked: null }, { checked: true, c: [{ t: 'text', v: 'klaar' }] }] });
    expect(blocks[3]).toMatchObject({ ordered: true });
    expect(blocks[4]).toEqual({ t: 'code', lang: 'sh', v: 'ls | wc -l' });
    const table = blocks[6] as Extract<(typeof blocks)[number], { t: 'table' }>;
    expect(table.head).toHaveLength(2);
    expect(table.rows[0]![0]).toEqual([{ t: 'code', v: '⌘K' }]);
    expect(table.rows[1]).toEqual([[{ t: 'text', v: 'a' }], []]);
    expect(blocks[8]).toEqual({ t: 'p', c: [{ t: 'text', v: '<b>geen html</b>' }] });
  });

  it('niet-gesloten codeblok loopt tot het eind', () => {
    expect(parseMarkdown('```\na\nb')).toEqual([{ t: 'code', lang: '', v: 'a\nb' }]);
  });
});
