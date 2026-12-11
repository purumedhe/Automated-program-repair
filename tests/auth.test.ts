import { describe, expect, it } from 'vitest';
import {
  hashPassword,
  parseCookieHeader,
  signSessionToken,
  validateCredentialsInput,
  verifyPassword,
  verifySessionToken,
} from '../api/_lib/auth';

describe('Authentication & Session Security Utilities', () => {
  it('validates usernames and passwords properly', () => {
    expect(validateCredentialsInput('Purumedhe', 'secret123')).toEqual({
      ok: true,
      username: 'purumedhe',
      password: 'secret123',
    });
    expect(validateCredentialsInput('ab', 'secret123').ok).toBe(false);
    expect(validateCredentialsInput('user name!', 'secret123').ok).toBe(false);
    expect(validateCredentialsInput('valid_user', '12345').ok).toBe(false);
  });

  it('hashes passwords with random salts and verifies timing-safely', () => {
    const h1 = hashPassword('mySecurePass!');
    const h2 = hashPassword('mySecurePass!');
    expect(h1).not.toBe(h2); // Unique random salt
    expect(h1).not.toContain('mySecurePass!');
    expect(verifyPassword('mySecurePass!', h1)).toBe(true);
    expect(verifyPassword('wrongPass!', h1)).toBe(false);
  });

  it('signs and verifies session tokens and rejects tampered tokens', () => {
    const token = signSessionToken('user-123', 'purumedhe');
    const decoded = verifySessionToken(token);
    expect(decoded).not.toBeNull();
    expect(decoded?.userId).toBe('user-123');
    expect(decoded?.username).toBe('purumedhe');

    const tampered = `${token.slice(0, -3)}xxx`;
    expect(verifySessionToken(tampered)).toBeNull();
  });

  it('parses cookie headers accurately', () => {
    const parsed = parseCookieHeader('foo=bar; apr_session=abc.def; theme=light');
    expect(parsed.apr_session).toBe('abc.def');
    expect(parsed.foo).toBe('bar');
  });
});
