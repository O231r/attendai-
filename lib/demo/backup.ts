/**
 * Local Mode backup files.
 *
 * The browser store is the database in Local Mode, so the manager
 * must be able to take it out of the browser. A backup is a plain
 * JSON document with a small envelope (`app`, `kind`, `format`) so
 * the restore screen can tell an AttendAI backup from any other
 * JSON file before writing anything.
 */
import {
  DEMO_SEED_VERSION,
  type DemoState,
} from './seed';

export const BACKUP_FORMAT = 1;

const ARRAY_FIELDS = [
  'employees',
  'branches',
  'shifts',
  'assignments',
  'attendance',
  'breaks',
  'leaves',
  'contracts',
  'payslips',
  // Money data: a backup without the ledger is not a backup of this app.
  'accounts',
  'journal',
  'bills',
  'notifications',
] as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isDemoState(value: unknown): value is DemoState {
  if (!isRecord(value)) return false;
  if (typeof value.seed_version !== 'number') return false;
  if (
    value.role !== 'employee' &&
    value.role !== 'manager' &&
    value.role !== 'owner'
  ) {
    return false;
  }
  if (!isRecord(value.session) || !isRecord(value.profile)) return false;
  if (!isRecord(value.company)) return false;
  if (
    typeof value.profile.id !== 'string' ||
    typeof value.company.id !== 'string'
  ) {
    return false;
  }
  return ARRAY_FIELDS.every((field) => Array.isArray(value[field]));
}

/** A human-readable file with an envelope the restore screen can check. */
export function serializeDemoBackup(state: DemoState): string {
  return JSON.stringify(
    {
      app: 'attendai',
      kind: 'local-backup',
      format: BACKUP_FORMAT,
      exported_at: new Date().toISOString(),
      state,
    },
    null,
    2
  );
}

/**
 * Accepts both the envelope written by this app and a bare state
 * object (handy if someone saved the old localStorage value by hand).
 * Throws a stable code the UI translates; never returns partial data.
 */
export function parseDemoBackup(raw: string): DemoState {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error('invalid_backup');
  }

  const candidate =
    isRecord(parsed) && isRecord(parsed.state) ? parsed.state : parsed;

  if (!isDemoState(candidate)) throw new Error('invalid_backup');
  if (candidate.seed_version !== DEMO_SEED_VERSION) {
    throw new Error('backup_version');
  }

  return candidate;
}
