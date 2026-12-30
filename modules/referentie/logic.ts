/**
 * Referentie: vastgepinde Postgram-documenten als naslag. Puur (geen React, geen server), zodat zowel de
 * server (omzetten) als de client (zoeken, Markdown) het delen en het los te testen is.
 */

export const DEFAULT_TAG = 'vastpinnen';

export type RefDoc = {
  id: string;
  title: string;
  /** Tekst zonder de titelregel (als die uit de inhoud kwam). */
  body: string;
  /** Overige tags (de pin-tag zelf niet), om op te groeperen/filteren. */
  tags: string[];
  visibility: 'personal' | 'work' | 'shared';
  /** `metadata.order` (laag eerst); null = achteraan op titel. */
  order: number | null;
  updatedAt: string;
};

type EntityLike = {
  id: string;
  content: string | null;
  visibility: RefDoc['visibility'];
  tags: string[];
  metadata: Record<string, unknown> | null;
  updated_at: string;
};

const MAX_TITLE = 200;

const fold = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** Titel uit `metadata.title`, anders de eerste niet-lege regel (zonder `#`); die regel valt dan uit de body. */
export function docFromEntity(e: EntityLike, pinTag: string): RefDoc {
  const meta = e.metadata ?? {};
  const content = (e.content ?? '').replace(/\r\n?/g, '\n');
  const lines = content.split('\n');
  let title = typeof meta.title === 'string' ? meta.title.trim() : '';
  let body = content;
  const i = lines.findIndex((l) => l.trim() !== '');
  const first = i >= 0 ? lines[i]!.trim() : '';
  const firstText = first.replace(/^#{1,6}\s+/, '').replace(/\s+#+\s*$/, '');
  if (!title && first) {
    title = firstText;
    body = lines.slice(i + 1).join('\n');
  } else if (title && first.startsWith('#') && fold(firstText) === fold(title)) {
    // Kop die gelijk is aan metadata.title niet nog eens tonen.
    body = lines.slice(i + 1).join('\n');
  }
  const order = typeof meta.order === 'number' && Number.isFinite(meta.order) ? meta.order : null;
  return {
    id: e.id,
    title: (title || 'Zonder titel').slice(0, MAX_TITLE),
    body: body.replace(/^\n+/, '').trimEnd(),
    tags: e.tags.filter((t) => t !== pinTag),
    visibility: e.visibility,
    order,
    updatedAt: e.updated_at
  };
}

/** Eerst op `order` (ontbrekend achteraan), dan op titel. */
export function sortDocs(docs: RefDoc[]): RefDoc[] {
  return [...docs].sort(
    (a, b) => (a.order ?? Infinity) - (b.order ?? Infinity) || a.title.localeCompare(b.title, 'nl', { sensitivity: 'base' })
  );
}


/** Alle woorden moeten voorkomen in titel, tags of tekst (hoofdletters en accenten maken niet uit). */
export function filterDocs(docs: RefDoc[], query: string, tag = ''): RefDoc[] {
  const words = fold(query).split(/\s+/).filter(Boolean);
  return docs.filter((d) => {
    if (tag && !d.tags.includes(tag)) return false;
    if (!words.length) return true;
    const hay = fold(`${d.title}\n${d.tags.join(' ')}\n${d.body}`);
    return words.every((w) => hay.includes(w));
  });
}

/** Tags die bij minstens één document voorkomen, met aantallen, voor de filterchips. */
export function tagCounts(docs: RefDoc[]): { tag: string; n: number }[] {
  const counts = new Map<string, number>();
  for (const d of docs) for (const t of d.tags) counts.set(t, (counts.get(t) ?? 0) + 1);
  return [...counts].map(([tag, n]) => ({ tag, n })).sort((a, b) => b.n - a.n || a.tag.localeCompare(b.tag));
}

// --- Markdown: een kleine, veilige subset (geen HTML), genoeg voor spiekbriefjes ---

export type Inline =
  | { t: 'text'; v: string }
  | { t: 'code'; v: string }
  | { t: 'strong'; c: Inline[] }
  | { t: 'em'; c: Inline[] }
  | { t: 'link'; href: string; c: Inline[] };

export type Block =
  | { t: 'h'; level: number; c: Inline[] }
  | { t: 'p'; c: Inline[] }
  | { t: 'list'; ordered: boolean; items: { checked: boolean | null; c: Inline[] }[] }
  | { t: 'code'; lang: string; v: string }
  | { t: 'quote'; c: Inline[] }
  | { t: 'table'; head: Inline[][]; rows: Inline[][][] }
  | { t: 'hr' };

/** Alleen http(s)- en mailto-links; de rest blijft gewone tekst. */
const safeHref = (href: string) => (/^(https?:\/\/|mailto:)/i.test(href) ? href : null);

export function parseInline(src: string): Inline[] {
  const out: Inline[] = [];
  let text = '';
  const flush = () => {
    if (text) out.push({ t: 'text', v: text });
    text = '';
  };
  let i = 0;
  while (i < src.length) {
    const rest = src.slice(i);
    let m: RegExpMatchArray | null;
    if ((m = rest.match(/^(`+)([\s\S]+?)\1(?!`)/))) {
      flush();
      out.push({ t: 'code', v: m[2]!.trim() || m[2]! });
    } else if ((m = rest.match(/^\[([^\]]+)\]\(([^)\s]+)\)/)) && safeHref(m[2]!)) {
      flush();
      out.push({ t: 'link', href: m[2]!, c: parseInline(m[1]!) });
    } else if ((m = rest.match(/^https?:\/\/[^\s<>()]+[^\s<>().,;:!?'"]/))) {
      flush();
      out.push({ t: 'link', href: m[0], c: [{ t: 'text', v: m[0] }] });
    } else if ((m = rest.match(/^(\*\*|__)(?=\S)([\s\S]*?\S)\1/))) {
      flush();
      out.push({ t: 'strong', c: parseInline(m[2]!) });
    } else if ((m = rest.match(/^(\*|_)(?=\S)([\s\S]*?\S)\1(?![*_\w])/)) && (m[1] === '*' || !/\w/.test(src[i - 1] ?? ''))) {
      flush();
      out.push({ t: 'em', c: parseInline(m[2]!) });
    } else if ((m = rest.match(/^\\([\\`*_[\]()#|-])/))) {
      text += m[1];
    } else {
      text += src[i];
      i += 1;
      continue;
    }
    i += m[0].length;
  }
  flush();
  return out;
}

const splitRow = (line: string) =>
  line
    .trim()
    .replace(/^\|/, '')
    .replace(/(?<!\\)\|$/, '')
    .split(/(?<!\\)\|/)
    .map((c) => parseInline(c.trim().replace(/\\\|/g, '|')));

const LIST = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/;
const isTableSep = (l: string) => /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(l) && l.includes('-');

export function parseMarkdown(src: string): Block[] {
  const lines = src.replace(/\r\n?/g, '\n').split('\n');
  const blocks: Block[] = [];
  let i = 0;
  const startsBlock = (l: string, next?: string) =>
    /^\s*(#{1,6}\s|```|~~~|>|(-{3,}|\*{3,}|_{3,})\s*$)/.test(l) || LIST.test(l) || (l.includes('|') && next !== undefined && isTableSep(next));

  while (i < lines.length) {
    const line = lines[i]!;
    let m: RegExpMatchArray | null;
    if (!line.trim()) {
      i += 1;
    } else if ((m = line.match(/^\s*(```|~~~)\s*([\w+-]*)/))) {
      const fence = m[1]!;
      const body: string[] = [];
      i += 1;
      while (i < lines.length && !lines[i]!.trim().startsWith(fence)) body.push(lines[i++]!);
      i += 1; // sluitende fence (of einde)
      blocks.push({ t: 'code', lang: m[2] ?? '', v: body.join('\n') });
    } else if ((m = line.match(/^\s*(#{1,6})\s+(.*?)\s*#*\s*$/))) {
      blocks.push({ t: 'h', level: m[1]!.length, c: parseInline(m[2]!) });
      i += 1;
    } else if (/^\s*(-{3,}|\*{3,}|_{3,})\s*$/.test(line)) {
      blocks.push({ t: 'hr' });
      i += 1;
    } else if (line.includes('|') && i + 1 < lines.length && isTableSep(lines[i + 1]!)) {
      const head = splitRow(line);
      const rows: Inline[][][] = [];
      i += 2;
      while (i < lines.length && lines[i]!.includes('|') && lines[i]!.trim()) rows.push(splitRow(lines[i++]!));
      blocks.push({ t: 'table', head, rows: rows.map((r) => head.map((_, k) => r[k] ?? [])) });
    } else if (/^\s*>/.test(line)) {
      const body: string[] = [];
      while (i < lines.length && /^\s*>/.test(lines[i]!)) body.push(lines[i++]!.replace(/^\s*>\s?/, ''));
      blocks.push({ t: 'quote', c: parseInline(body.join('\n')) });
    } else if ((m = line.match(LIST))) {
      const ordered = /\d/.test(m[2]!);
      const items: { checked: boolean | null; c: Inline[] }[] = [];
      while (i < lines.length) {
        const l = lines[i]!;
        const lm = l.match(LIST);
        if (lm && /\d/.test(lm[2]!) === ordered) {
          const task = lm[3]!.match(/^\[([ xX])\]\s+(.*)$/);
          const indent = lm[1]!.length >= 2 ? '\u2003' : '';
          items.push(task ? { checked: task[1] !== ' ', c: parseInline(indent + task[2]!) } : { checked: null, c: parseInline(indent + lm[3]!) });
          i += 1;
        } else if (l.trim() && /^\s{2,}/.test(l) && items.length) {
          // vervolgregel van het vorige item
          items[items.length - 1]!.c.push({ t: 'text', v: ' ' }, ...parseInline(l.trim()));
          i += 1;
        } else break;
      }
      blocks.push({ t: 'list', ordered, items });
    } else {
      const body: string[] = [line.trim()];
      i += 1;
      while (i < lines.length && lines[i]!.trim() && !startsBlock(lines[i]!, lines[i + 1])) body.push(lines[i++]!.trim());
      // Enkele regelovergangen blijven staan (zoals in Obsidian): sjablonen en lijstjes zijn regel voor regel.
      blocks.push({ t: 'p', c: parseInline(body.join('\n')) });
    }
  }
  return blocks;
}
