import { describe, expect, it } from 'vitest';
import {
  isManagerRole,
  isUuid,
  resolveRouteForRole,
  rpcErrorKey,
} from '@/lib/auth/routing';

describe('resolveRouteForRole (FR-1.2, bug #6)', () => {
  it('routes employees to /home', () => {
    expect(resolveRouteForRole('employee')).toBe('/home');
  });
  it('routes managers to /dashboard', () => {
    expect(resolveRouteForRole('manager')).toBe('/dashboard');
  });
  it('routes owners to /dashboard', () => {
    expect(resolveRouteForRole('owner')).toBe('/dashboard');
  });
  it('routes unknown roles to /login', () => {
    expect(resolveRouteForRole(null)).toBe('/login');
    expect(resolveRouteForRole(undefined)).toBe('/login');
  });
});

describe('isManagerRole', () => {
  it('accepts owner and manager', () => {
    expect(isManagerRole('owner')).toBe(true);
    expect(isManagerRole('manager')).toBe(true);
  });
  it('rejects employee', () => {
    expect(isManagerRole('employee')).toBe(false);
    expect(isManagerRole(null)).toBe(false);
  });
});

describe('isUuid (FR-5.4 AC: UUID ids only, bug #12)', () => {
  it('accepts valid UUIDs', () => {
    expect(isUuid('550e8400-e29b-41d4-a716-446655440000')).toBe(true);
  });
  it('rejects integers where UUIDs are expected', () => {
    expect(isUuid(42)).toBe(false);
    expect(isUuid('123')).toBe(false);
  });
  it('rejects malformed strings', () => {
    expect(isUuid('not-a-uuid')).toBe(false);
    expect(isUuid('')).toBe(false);
    expect(isUuid(null)).toBe(false);
  });
});

describe('rpcErrorKey', () => {
  it('extracts known RPC exception keys', () => {
    expect(rpcErrorKey({ message: 'outside_geofence' })).toBe('outside_geofence');
    expect(rpcErrorKey({ message: 'Error: break_exists' })).toBe('break_exists');
  });
  it('falls back to unexpected for non-P0001 codes', () => {
    expect(rpcErrorKey({ code: '42501', message: 'permission denied' })).toBe('unexpected');
  });
  it('falls back to unexpected for unknown P0001 messages', () => {
    expect(rpcErrorKey({ code: 'P0001', message: 'something else' })).toBe('unexpected');
  });
});
