/**
 * Gedeelde tekst uit het deelmenu (Web Share Target) of een Opdracht: `/?title=…&text=…&url=…`.
 * Vult alleen het invoervenster; opslaan doet de gebruiker zelf.
 */
export function parseShare(search: string): { title: string; notes: string } | null {
  const q = new URLSearchParams(search);
  const get = (key: string) => (q.get(key) ?? '').replace(/\r\n/g, '\n').trim();
  const text = get('text');
  // Android zet de link vaak in `text` in plaats van in `url`.
  const url = text.includes(get('url')) ? '' : get('url');
  const lines = [get('title'), ...text.split('\n'), url].map((l) => l.trim()).filter(Boolean);
  const [first, ...rest] = lines.filter((l, i) => lines.indexOf(l) === i);
  if (!first) return null;
  const title = first.length > 200 ? `${first.slice(0, 199).trimEnd()}…` : first;
  return { title, notes: (title === first ? rest : [first, ...rest]).join('\n').slice(0, 10_000) };
}

/** Eén keer lezen bij het openen, en uit de adresbalk halen zodat herladen niet opnieuw deelt. */
export function takeShare() {
  const share = parseShare(window.location.search);
  if (share) window.history.replaceState(null, '', '/#/inbox');
  return share;
}
