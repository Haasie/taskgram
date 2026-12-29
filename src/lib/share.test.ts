import { expect, it } from 'vitest';
import { parseShare } from './share';

const parse = (o: Record<string, string>) => parseShare(`?${new URLSearchParams(o)}`);

it('maakt van gedeelde inhoud een titel en notities', () => {
  expect(parse({ title: 'Artikel', url: 'https://a.nl/x' })).toEqual({ title: 'Artikel', notes: 'https://a.nl/x' });
  expect(parse({ title: 'Artikel', text: 'Artikel\nhttps://a.nl/x', url: 'https://a.nl/x' })).toEqual({ title: 'Artikel', notes: 'https://a.nl/x' });
  expect(parse({ text: 'https://a.nl/x' })).toEqual({ title: 'https://a.nl/x', notes: '' });
  const long = 'x'.repeat(300);
  expect(parse({ text: long })).toEqual({ title: `${'x'.repeat(199)}…`, notes: long });
  expect(parse({ utm: 'x' })).toBeNull();
});
