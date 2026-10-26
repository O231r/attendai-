import { describe, expect, it } from 'vitest';
import {
  parseDemoBackup,
  serializeDemoBackup,
} from '../lib/demo/backup';
import { buildDemoSeed } from '../lib/demo/seed';

describe('local-mode backup files', () => {
  const state = buildDemoSeed('manager');

  it('round-trips a state through the envelope', () => {
    const restored = parseDemoBackup(serializeDemoBackup(state));
    expect(restored.role).toBe('manager');
    expect(restored.profile.id).toBe(state.profile.id);
    expect(restored.employees).toHaveLength(state.employees.length);
    expect(restored.payslips).toHaveLength(state.payslips.length);
  });

  it('accepts a bare state object as well as the envelope', () => {
    const restored = parseDemoBackup(JSON.stringify(state));
    expect(restored.company.id).toBe(state.company.id);
  });

  it('rejects something that is not JSON', () => {
    expect(() => parseDemoBackup('not json')).toThrow('invalid_backup');
  });

  it('rejects JSON without the required tables', () => {
    expect(() =>
      parseDemoBackup(JSON.stringify({ hello: 'world' }))
    ).toThrow('invalid_backup');
  });

  it('rejects an unknown role', () => {
    expect(() =>
      parseDemoBackup(
        JSON.stringify({ ...state, role: 'superadmin' })
      )
    ).toThrow('invalid_backup');
  });

  it('refuses a backup from a different seed version', () => {
    expect(() =>
      parseDemoBackup(
        JSON.stringify({ ...state, seed_version: state.seed_version - 1 })
      )
    ).toThrow('backup_version');
  });
});
