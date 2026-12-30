import type { TaskDelegation } from './types.js';

const MINDROOM_UNIVERSAL_ORIGIN = 'https://chat.mindroom.chat';
const CONTROL_OR_WHITESPACE = /[\u0000-\u001f\u007f\s]/;
const MATRIX_ROOM_ID_OR_ALIAS = /^(?:![^:\s]+(?::\S+)?|#[^:\s]+:\S+)$/;
const MATRIX_EVENT_ID = /^\$\S+$/;
const MINDROOM_SECTIONS = new Set(['home', 'threads', 'direct', 'activity']);
const MINDROOM_QUERY_KEYS = new Set(['via', 'viaServers', 'threadId', 'focusEvent', 'forkRoom', 'forkThread', 'forkAt']);
const PASEO_STATIC_ROUTES = new Set(['sessions', 'schedules', 'open-project', 'new']);
const PASEO_SETTINGS_SECTIONS = new Set(['general', 'hosts', 'appearance', 'sidebar', 'chat', 'shortcuts', 'notifications', 'about']);

export type DelegationLinkTarget = {
  href: string;
  openInNewTab: boolean;
};

/**
 * Accepts safe `https://` URLs and native `paseo://` deep links; rejects scripts, whitespace,
 * control characters, credentials in URLs, and unknown schemes.
 */
export function isSafeDelegationUrl(url: string | null | undefined): url is string {
  if (!url || CONTROL_OR_WHITESPACE.test(url)) return false;
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }
  if (parsed.username || parsed.password) return false;
  if (parsed.protocol === 'https:') return Boolean(parsed.hostname);
  if (parsed.protocol === 'paseo:') return url.startsWith('paseo://');
  return false;
}

export function isPaseoDelegation(d: Pick<TaskDelegation, 'target' | 'resolved_target' | 'url'>): boolean {
  if ((d.resolved_target ?? d.target) === 'paseo') return true;
  return typeof d.url === 'string' && d.url.startsWith('paseo://');
}

function decodeSegmentSafe(raw: string): string | null {
  try {
    const decoded = decodeURIComponent(raw);
    if (!decoded || CONTROL_OR_WHITESPACE.test(decoded)) return null;
    return decoded;
  } catch {
    return null;
  }
}

function encodeMindRoomSegment(decoded: string): string {
  // Keep `!`, `$`, and `:` readable while keeping `#`, `/`, `?`, `&`, and `%` percent-encoded so
  // room aliases (`#alias:server`) stay in the path instead of starting a fragment.
  return encodeURIComponent(decoded).replace(/%21/gi, '!').replace(/%24/gi, '$').replace(/%3A/gi, ':');
}

/**
 * Converts a Paseo web URL (e.g. `https://paseo.haasie.nl/` or
 * `https://paseo.haasie.nl/h/<serverId>/agent/<agentId>`) into a `paseo://` native deep link.
 * Unknown paths fall back to `paseo:///` so the native app opens cleanly at its root.
 */
export function toPaseoNativeUrl(rawUrl: string): string {
  if (rawUrl.startsWith('paseo://')) return rawUrl;
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return 'paseo:///';
  }
  const segments = parsed.pathname.split('/').filter(Boolean);
  if (segments.length === 0) return 'paseo:///';

  const [first, second, third, fourth] = segments;
  if (first === 'h' && second) {
    if (segments.length === 2) return `paseo://h/${second}`;
    if (segments.length === 4 && (third === 'agent' || third === 'workspace') && fourth) {
      return `paseo://h/${second}/${third}/${fourth}`;
    }
  }
  if (segments.length === 1 && first && PASEO_STATIC_ROUTES.has(first)) {
    return `paseo://${first}`;
  }
  if (first === 'settings') {
    if (segments.length === 1) return 'paseo://settings';
    if (segments.length === 2 && second && PASEO_SETTINGS_SECTIONS.has(second.toLowerCase())) {
      return `paseo://settings/${second.toLowerCase()}`;
    }
  }
  return 'paseo:///';
}

function buildMindRoomUrl(section: string, roomIdOrAlias: string, eventId?: string, sourceParams?: URLSearchParams): string {
  const path = eventId
    ? `/${section}/${encodeMindRoomSegment(roomIdOrAlias)}/${encodeMindRoomSegment(eventId)}`
    : `/${section}/${encodeMindRoomSegment(roomIdOrAlias)}`;
  const target = new URL(path, MINDROOM_UNIVERSAL_ORIGIN);
  if (sourceParams) {
    for (const [key, value] of sourceParams.entries()) {
      if (MINDROOM_QUERY_KEYS.has(key) && value && !CONTROL_OR_WHITESPACE.test(value)) {
        target.searchParams.append(key, value);
      }
    }
  }
  return target.toString();
}

function parseMatrixPathAndParams(
  rawPath: string,
  params?: URLSearchParams
): { section: string; room: string; event?: string; params?: URLSearchParams } | null {
  const rawSegments = rawPath.replace(/^\/+|\/+$/g, '').split('/').filter(Boolean);
  if (rawSegments.length === 0) return null;

  const decoded = rawSegments.map(decodeSegmentSafe);
  if (decoded.some((s) => s === null)) return null;
  const segments = decoded as string[];

  const [first, second, third] = segments;
  if (!first) return null;

  // `/home/<room>[/<event>]`, `/threads/<room>[/<event>]`, `/direct/<room>[/<event>]`,
  // `/activity/<room>[/<event>]`, or `/room/<room>[/<event>]` (Element / Cinny / Matrix).
  if ((MINDROOM_SECTIONS.has(first) || first === 'room') && second && MATRIX_ROOM_ID_OR_ALIAS.test(second)) {
    const section = MINDROOM_SECTIONS.has(first) ? first : 'home';
    if (segments.length === 2) return { section, room: second, params };
    if (segments.length === 3 && third && MATRIX_EVENT_ID.test(third)) {
      return { section, room: second, event: third, params };
    }
    return null;
  }

  // `/<room>[/<event>]` (matrix.to or MindRoom direct room permalink).
  if (MATRIX_ROOM_ID_OR_ALIAS.test(first)) {
    if (segments.length === 1) return { section: 'home', room: first, params };
    if (segments.length === 2 && second && MATRIX_EVENT_ID.test(second)) {
      return { section: 'home', room: first, event: second, params };
    }
  }

  return null;
}

/**
 * Converts a Matrix / self-hosted MindRoom / Element / `matrix.to` room or event URL into a
 * `https://chat.mindroom.chat/...` Universal Link / Android App Link so the native MindRoom app
 * intercepts it on mobile.
 */
export function toMindRoomUniversalUrl(rawUrl: string): string | null {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'https:') return null;
  if (parsed.origin === MINDROOM_UNIVERSAL_ORIGIN) return rawUrl;

  // Hash-based Matrix links: Element (`/#/room/!<room>[/$<event>]`) and `matrix.to` (`/#/!<room>[/$<event>]`).
  if (parsed.hash.startsWith('#/')) {
    const hashBody = parsed.hash.slice(1); // starts with '/'
    const queryIndex = hashBody.indexOf('?');
    const hashPath = queryIndex === -1 ? hashBody : hashBody.slice(0, queryIndex);
    const hashParams = queryIndex === -1 ? undefined : new URLSearchParams(hashBody.slice(queryIndex + 1));
    const match = parseMatrixPathAndParams(hashPath, hashParams);
    if (match) return buildMindRoomUrl(match.section, match.room, match.event, match.params);
  }

  // Path-based MindRoom / Matrix links on a self-hosted domain.
  const pathMatch = parseMatrixPathAndParams(parsed.pathname, parsed.searchParams);
  if (pathMatch) return buildMindRoomUrl(pathMatch.section, pathMatch.room, pathMatch.event, pathMatch.params);

  return null;
}

/**
 * Resolves the link target for a delegated task:
 * - Desktop: keeps the stored web URL and opens `https://` links in a new tab.
 * - Mobile (iOS / Android): converts Paseo to `paseo://...` and Matrix/MindRoom links to
 *   `https://chat.mindroom.chat/...` Universal Links, opening without `target="_blank"` so the OS
 *   hands off directly to the native app instead of opening an in-app browser sheet.
 */
export function resolveDelegationLink(
  d: Pick<TaskDelegation, 'target' | 'resolved_target' | 'url'> | null | undefined,
  opts: { mobile: boolean }
): DelegationLinkTarget | null {
  if (!d || !isSafeDelegationUrl(d.url)) return null;
  const rawUrl = d.url;

  if (!opts.mobile) {
    return { href: rawUrl, openInNewTab: rawUrl.startsWith('https://') };
  }

  if (isPaseoDelegation(d)) {
    return { href: toPaseoNativeUrl(rawUrl), openInNewTab: false };
  }

  const mindRoomUrl = toMindRoomUniversalUrl(rawUrl);
  return { href: mindRoomUrl ?? rawUrl, openInNewTab: false };
}
