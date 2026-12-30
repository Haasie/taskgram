import { describe, expect, it } from 'vitest';
import {
  isPaseoDelegation,
  isSafeDelegationUrl,
  resolveDelegationLink,
  toMindRoomUniversalUrl,
  toPaseoNativeUrl
} from './delegationLinks.js';

describe('isSafeDelegationUrl', () => {
  it('accepts safe https:// and paseo:// URLs', () => {
    expect(isSafeDelegationUrl('https://chat.haasie.nl/#/room/!room/$event')).toBe(true);
    expect(isSafeDelegationUrl('https://paseo.haasie.nl/')).toBe(true);
    expect(isSafeDelegationUrl('paseo:///')).toBe(true);
    expect(isSafeDelegationUrl('paseo://h/server-1/agent/agent-1')).toBe(true);
  });

  it('rejects unsafe schemes, credentials, whitespace, and malformed values', () => {
    for (const bad of [
      null,
      undefined,
      '',
      'javascript:alert(1)',
      'data:text/html,<script>',
      'http://paseo.haasie.nl/',
      'paseo:alert(1)',
      'https://user:pass@chat.haasie.nl/',
      'https://chat.haasie.nl/ room',
      'https://chat.haasie.nl/\nfoo'
    ]) {
      expect(isSafeDelegationUrl(bad)).toBe(false);
    }
  });
});

describe('isPaseoDelegation', () => {
  it('detects paseo by resolved_target, target fallback, or paseo:// URL', () => {
    expect(isPaseoDelegation({ target: 'auto', resolved_target: 'paseo', url: 'https://paseo.haasie.nl/' })).toBe(true);
    expect(isPaseoDelegation({ target: 'paseo', resolved_target: null, url: 'https://paseo.haasie.nl/' })).toBe(true);
    expect(isPaseoDelegation({ target: 'auto', resolved_target: null, url: 'paseo:/// ' })).toBe(true);
    expect(isPaseoDelegation({ target: 'auto', resolved_target: 'kennis', url: 'https://chat.haasie.nl/#/room/!a/$b' })).toBe(false);
  });
});

describe('toPaseoNativeUrl', () => {
  it('converts Paseo web URLs to paseo:// deep links', () => {
    expect(toPaseoNativeUrl('https://paseo.haasie.nl/')).toBe('paseo:///');
    expect(toPaseoNativeUrl('https://paseo.haasie.nl')).toBe('paseo:///');
    expect(toPaseoNativeUrl('https://paseo.haasie.nl/h/srv-1/agent/ag-42')).toBe('paseo://h/srv-1/agent/ag-42');
    expect(toPaseoNativeUrl('https://app.paseo.sh/h/srv-1/workspace/ws-9')).toBe('paseo://h/srv-1/workspace/ws-9');
    expect(toPaseoNativeUrl('https://paseo.haasie.nl/h/srv-1')).toBe('paseo://h/srv-1');
    expect(toPaseoNativeUrl('https://paseo.haasie.nl/sessions')).toBe('paseo://sessions');
    expect(toPaseoNativeUrl('https://paseo.haasie.nl/settings/appearance')).toBe('paseo://settings/appearance');
    expect(toPaseoNativeUrl('https://paseo.haasie.nl/unknown/subpath')).toBe('paseo:///');
    expect(toPaseoNativeUrl('paseo://h/srv-1/agent/ag-42')).toBe('paseo://h/srv-1/agent/ag-42');
  });
});

describe('toMindRoomUniversalUrl', () => {
  it('converts Element / self-hosted hash room links to MindRoom Universal Links', () => {
    expect(
      toMindRoomUniversalUrl(
        'https://chat.haasie.nl/#/room/!YPvm-HoQJ_pfUcoMdPJ_C0NMvU6zMUN5FdBIsm7MfDY/$6raA3O2y4YqBlaeyUZVaYIslmb22o1B0igNc48pYd0o'
      )
    ).toBe(
      'https://chat.mindroom.chat/home/!YPvm-HoQJ_pfUcoMdPJ_C0NMvU6zMUN5FdBIsm7MfDY/$6raA3O2y4YqBlaeyUZVaYIslmb22o1B0igNc48pYd0o'
    );

    expect(toMindRoomUniversalUrl('https://chat.haasie.nl/#/room/!abc:haasie.nl')).toBe(
      'https://chat.mindroom.chat/home/!abc:haasie.nl'
    );
  });

  it('percent-encodes # in room aliases so they stay in the URL path', () => {
    expect(toMindRoomUniversalUrl('https://chat.haasie.nl/#/room/%23algemeen:haasie.nl/$ev1')).toBe(
      'https://chat.mindroom.chat/home/%23algemeen:haasie.nl/$ev1'
    );
  });

  it('converts matrix.to and self-hosted MindRoom path links', () => {
    expect(toMindRoomUniversalUrl('https://matrix.to/#/!room:haasie.nl/$ev1?via=haasie.nl')).toBe(
      'https://chat.mindroom.chat/home/!room:haasie.nl/$ev1?via=haasie.nl'
    );
    expect(toMindRoomUniversalUrl('https://chat.haasie.nl/threads/!room:haasie.nl?threadId=$root&utm=drop')).toBe(
      'https://chat.mindroom.chat/threads/!room:haasie.nl?threadId=%24root'
    );
    expect(toMindRoomUniversalUrl('https://chat.haasie.nl/room/!room:haasie.nl/$ev1')).toBe(
      'https://chat.mindroom.chat/home/!room:haasie.nl/$ev1'
    );
    expect(toMindRoomUniversalUrl('https://chat.mindroom.chat/home/!room:haasie.nl/$ev1')).toBe(
      'https://chat.mindroom.chat/home/!room:haasie.nl/$ev1'
    );
  });

  it('returns null for non-room URLs', () => {
    expect(toMindRoomUniversalUrl('https://chat.haasie.nl/')).toBeNull();
    expect(toMindRoomUniversalUrl('https://example.org/docs')).toBeNull();
  });
});

describe('resolveDelegationLink', () => {
  const matrixDelegation = {
    target: 'auto' as const,
    resolved_target: 'kennis',
    url: 'https://chat.haasie.nl/#/room/!YPvm-HoQJ_pfUcoMdPJ_C0NMvU6zMUN5FdBIsm7MfDY/$6raA3O2y4YqBlaeyUZVaYIslmb22o1B0igNc48pYd0o'
  };

  const paseoDelegation = {
    target: 'paseo' as const,
    resolved_target: 'paseo',
    url: 'https://paseo.haasie.nl/'
  };

  it('keeps web URLs and opens in a new tab on desktop', () => {
    expect(resolveDelegationLink(matrixDelegation, { mobile: false })).toEqual({
      href: matrixDelegation.url,
      openInNewTab: true
    });
    expect(resolveDelegationLink(paseoDelegation, { mobile: false })).toEqual({
      href: 'https://paseo.haasie.nl/',
      openInNewTab: true
    });
    expect(resolveDelegationLink({ ...paseoDelegation, url: 'paseo://h/s/agent/a' }, { mobile: false })).toEqual({
      href: 'paseo://h/s/agent/a',
      openInNewTab: false
    });
  });

  it('resolves native MindRoom and Paseo links without target=_blank on mobile', () => {
    expect(resolveDelegationLink(matrixDelegation, { mobile: true })).toEqual({
      href: 'https://chat.mindroom.chat/home/!YPvm-HoQJ_pfUcoMdPJ_C0NMvU6zMUN5FdBIsm7MfDY/$6raA3O2y4YqBlaeyUZVaYIslmb22o1B0igNc48pYd0o',
      openInNewTab: false
    });
    expect(resolveDelegationLink(paseoDelegation, { mobile: true })).toEqual({
      href: 'paseo:///',
      openInNewTab: false
    });
  });

  it('returns null for missing or unsafe URLs', () => {
    expect(resolveDelegationLink(null, { mobile: true })).toBeNull();
    expect(resolveDelegationLink({ ...matrixDelegation, url: 'javascript:alert(1)' }, { mobile: true })).toBeNull();
  });
});
