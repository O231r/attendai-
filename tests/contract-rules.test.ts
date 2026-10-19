import { describe, expect, it } from 'vitest';
import {
  derivedStatus,
  daysBetweenIso,
  daysUntilEnd,
  normalizeEndDate,
  normalizeProbation,
  probationEndDate,
  PROBATION_MAX_DAYS,
  PROBATION_MIN_DAYS,
  renewalAlertLevel,
  validateContract,
  type ContractDraft,
} from '@/lib/contracts/rules';

const TODAY = '2026-03-18';

function draft(over: Partial<ContractDraft> = {}): ContractDraft {
  return {
    employeeId: 'e1',
    type: 'fixed',
    startDate: '2026-01-01',
    endDate: '2027-01-01',
    probationDays: 90,
    status: 'active',
    ...over,
  };
}

describe('date maths', () => {
  it('counts whole days between dates', () => {
    expect(daysBetweenIso('2026-01-01', '2026-01-31')).toBe(30);
    expect(daysBetweenIso('2026-01-01', '2026-01-01')).toBe(0);
  });

  it('goes negative when the end is before the start', () => {
    expect(daysBetweenIso('2026-02-01', '2026-01-01')).toBe(-31);
  });

  it('crosses a leap day', () => {
    expect(daysBetweenIso('2024-02-28', '2024-03-01')).toBe(2);
  });

  it('returns 0 rather than NaN for junk input', () => {
    expect(daysBetweenIso('not-a-date', '2026-01-01')).toBe(0);
  });
});

describe('normalisation', () => {
  it('clears the end date for an indefinite contract', () => {
    expect(normalizeEndDate('indefinite', '2027-01-01')).toBeNull();
    expect(normalizeEndDate('fixed', '2027-01-01')).toBe('2027-01-01');
  });

  it('clamps probation to the Saudi 90-180 day window', () => {
    expect(PROBATION_MIN_DAYS).toBe(90);
    expect(PROBATION_MAX_DAYS).toBe(180);
    expect(normalizeProbation('fixed', 10, TODAY, '2027-01-01')).toBe(90);
    expect(normalizeProbation('fixed', 365, TODAY, '2027-01-01')).toBe(180);
    expect(normalizeProbation('fixed', 120, TODAY, '2027-01-01')).toBe(120);
  });

  it('drops probation on an indefinite contract', () => {
    expect(normalizeProbation('indefinite', 90, TODAY, null)).toBeNull();
  });

  it('never lets probation outlast its contract', () => {
    // A 45-day contract cannot contain a 90-day probation.
    expect(normalizeProbation('fixed', 90, TODAY, '2026-04-30')).toBe(43);
  });

  it('treats zero and negative as no probation', () => {
    expect(normalizeProbation('fixed', 0, TODAY, '2027-01-01')).toBeNull();
    expect(normalizeProbation('fixed', -5, TODAY, '2027-01-01')).toBeNull();
  });
});

describe('validation', () => {
  it('accepts a well-formed fixed contract', () => {
    expect(validateContract(draft())).toEqual({ ok: true, problems: [] });
  });

  it('requires an employee', () => {
    const r = validateContract(draft({ employeeId: '' }));
    expect(r.problems).toContain('employee_required');
  });

  it('requires an end date for a fixed contract', () => {
    const r = validateContract(draft({ endDate: null }));
    expect(r.problems).toContain('end_date_required');
  });

  it('refuses an end date before the start', () => {
    const r = validateContract(
      draft({ startDate: '2026-06-01', endDate: '2026-01-01' })
    );
    expect(r.problems).toContain('end_before_start');
  });

  it('refuses an end date on an indefinite contract', () => {
    const r = validateContract(draft({ type: 'indefinite' }));
    expect(r.problems).toContain('indefinite_has_end');
  });

  it('accepts an indefinite contract with no end date', () => {
    const r = validateContract(
      draft({ type: 'indefinite', endDate: null, probationDays: null })
    );
    expect(r.ok).toBe(true);
  });

  it('rejects a probation outside 90-180 even if normalisation was skipped', () => {
    expect(
      validateContract(draft({ probationDays: 30 })).problems
    ).toContain('probation_out_of_range');
    expect(
      validateContract(draft({ probationDays: 400 })).problems
    ).toContain('probation_out_of_range');
  });
});

describe('renewal alerts (FR-8.2)', () => {
  it('reports only the largest threshold that has been reached', () => {
    // 88 days left: inside the 90-day window, but NOT inside 30.
    expect(
      renewalAlertLevel({ end_date: '2026-06-14', status: 'active' }, TODAY)
    ).toBe(90);

    // Exactly 60.
    expect(
      renewalAlertLevel({ end_date: '2026-05-17', status: 'active' }, TODAY)
    ).toBe(60);

    // Exactly 7.
    expect(
      renewalAlertLevel({ end_date: '2026-03-25', status: 'active' }, TODAY)
    ).toBe(7);
  });

  it('stays quiet above 90 days', () => {
    expect(
      renewalAlertLevel({ end_date: '2026-09-01', status: 'active' }, TODAY)
    ).toBeNull();
  });

  it('stays quiet for an indefinite or already-decided contract', () => {
    expect(
      renewalAlertLevel({ end_date: null, status: 'active' }, TODAY)
    ).toBeNull();
    expect(
      renewalAlertLevel(
        { end_date: '2026-04-01', status: 'terminated' },
        TODAY
      )
    ).toBeNull();
  });

  it('stays quiet once the date has passed', () => {
    expect(
      renewalAlertLevel({ end_date: '2026-01-01', status: 'active' }, TODAY)
    ).toBeNull();
  });

  it('measures days until the end, not since the start', () => {
    expect(daysUntilEnd({ end_date: '2026-03-28' }, TODAY)).toBe(10);
    expect(daysUntilEnd({ end_date: null }, TODAY)).toBeNull();
  });
});

describe('derived status', () => {
  it('stays active for an indefinite contract', () => {
    expect(
      derivedStatus(
        { type: 'indefinite', end_date: null, status: 'active' },
        TODAY
      )
    ).toBe('active');
  });

  it('becomes expiring inside 90 days and expired after the end', () => {
    expect(
      derivedStatus(
        { type: 'fixed', end_date: '2026-04-01', status: 'active' },
        TODAY
      )
    ).toBe('expiring');
    expect(
      derivedStatus(
        { type: 'fixed', end_date: '2026-03-01', status: 'active' },
        TODAY
      )
    ).toBe('expired');
  });

  it('never resurrects a terminated contract', () => {
    // The end date is still in the future, but a manager ended
    // this one deliberately — it must stay terminated.
    expect(
      derivedStatus(
        { type: 'fixed', end_date: '2027-01-01', status: 'terminated' },
        TODAY
      )
    ).toBe('terminated');
  });
});

describe('probation end (FR-8.3)', () => {
  it('adds the probation days to the start date', () => {
    expect(
      probationEndDate({
        type: 'fixed',
        start_date: '2026-01-01',
        probation_days: 90,
      })
    ).toBe('2026-04-01');
  });

  it('never ends probation on an indefinite contract', () => {
    expect(
      probationEndDate({
        type: 'indefinite',
        start_date: '2026-01-01',
        probation_days: 90,
      })
    ).toBeNull();
  });

  it('returns null when there is no probation', () => {
    expect(
      probationEndDate({
        type: 'fixed',
        start_date: '2026-01-01',
        probation_days: null,
      })
    ).toBeNull();
  });
});