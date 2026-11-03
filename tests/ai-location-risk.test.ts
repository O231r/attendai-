import { beforeEach, describe, expect, it } from 'vitest';
import {
  LOCATION_RISK_FLAG_TYPE,
  RISK_MEDIUM_FLOOR,
  RISK_WEIGHTS,
  buildLocationRiskFlag,
  f2Targets,
  locationRisk,
  planLocationRiskSweep,
  type F2Targets,
  type LocationRiskInput,
  type PastReading,
  type RiskSweepLog,
} from '@/lib/ai/location-risk';
import { defaultAiSettings } from '@/lib/ai/rules';
import type { AiSettingRow } from '@/lib/supabase/types';
import { todayInZone } from '@/lib/dates';
import {
  demoCheckIn,
  demoUpdateAiSetting,
  enterDemo,
  exitDemo,
  getDemoState,
} from '@/lib/demo/store';

const COMPANY = '11111111-1111-4111-8111-111111111111';
const EMPLOYEE = '22222222-2222-4222-8222-222222222222';
const OTHER = '55555555-5555-4555-8555-555555555555';
const BRANCH = { lat: 24.7136, lng: 46.6753, radius_m: 150 };
/** About 2.2 km from the branch: a point a pinned device keeps reusing. */
const PINNED = { lat: 24.6936, lng: 46.6753 };
/** About 47 km away — the other end of a trip that cannot be made. */
const AWAY = { lat: 24.2936, lng: 46.6753 };
/** About 145 m from the branch, i.e. just inside the fence. */
const EDGE = { lat: 24.7149, lng: 46.6753 };

const TARGETS: F2Targets = f2Targets();

function reading(over: Partial<LocationRiskInput['current']> = {}) {
  return {
    lat: BRANCH.lat,
    lng: BRANCH.lng,
    accuracy_m: 10,
    at: '2026-10-12T07:58:00.000Z',
    distance_m: 8,
    ...over,
  };
}

function past(
  workDate: string,
  position: { lat: number; lng: number } = BRANCH,
  time = '08:00'
): PastReading {
  return {
    work_date: workDate,
    check_in_at: `${workDate}T${time}:00.000Z`,
    lat: position.lat,
    lng: position.lng,
  };
}

function input(over: Partial<LocationRiskInput> = {}): LocationRiskInput {
  return {
    current: reading(),
    geofence: BRANCH,
    previous: past('2026-10-11'),
    history: [past('2026-10-11')],
    ...over,
  };
}

let idCounter = 0;
function nextId() {
  return `sweep-${idCounter++}`;
}

/** Dates sort as strings here, so they need the zero. */
function isoDay(day: number) {
  return `2026-10-${String(day).padStart(2, '0')}`;
}

function sweepLog(
  id: string,
  workDate: string,
  position: { lat: number; lng: number } | null,
  over: Partial<RiskSweepLog> = {}
): RiskSweepLog {
  return {
    id,
    employee_id: EMPLOYEE,
    work_date: workDate,
    check_in_at: position ? `${workDate}T08:00:00.000Z` : null,
    lat: position?.lat ?? null,
    lng: position?.lng ?? null,
    accuracy_m: 12,
    distance_m: position ? 15 : null,
    method: 'gps',
    ...over,
  };
}

/** Six days pinned to one point that is not the branch. */
function pinnedWeek() {
  return [12, 11, 10, 9, 8, 7].map((day) =>
    sweepLog(`pin-${day}`, isoDay(day), PINNED)
  );
}

/** Six days at the branch, each one a different reading, as real GPS is. */
function driftingWeek(employeeId = EMPLOYEE) {
  return [0, 1, 2, 3, 4, 5].map((day) =>
    sweepLog(
      `drift-${employeeId}-${day}`,
      isoDay(12 - day),
      { lat: BRANCH.lat + day * 0.0004, lng: BRANCH.lng },
      { employee_id: employeeId }
    )
  );
}

function sweep(over: Partial<Parameters<typeof planLocationRiskSweep>[0]>) {
  return planLocationRiskSweep({
    companyId: COMPANY,
    logs: [],
    branches: [BRANCH],
    settings: defaultAiSettings(COMPANY),
    existingFlags: [],
    idFor: nextId,
    nowIso: '2026-10-12T12:00:00.000Z',
    ...over,
  });
}

function withF2Settings(patch: Partial<AiSettingRow>): AiSettingRow[] {
  return defaultAiSettings(COMPANY).map((setting) =>
    setting.feature_code === 'F2' ? { ...setting, ...patch } : setting
  );
}

beforeEach(() => {
  exitDemo();
});

describe('F2 location risk signals (AI Features Spec F2)', () => {
  it('stays silent for a normal check-in at the branch', () => {
    const risk = locationRisk(input());
    expect(risk.score).toBe(0);
    expect(risk.level).toBe('low');
    expect(risk.signals).toHaveLength(0);
  });

  it('treats a reported mock location as high on its own', () => {
    const risk = locationRisk(
      input({ current: reading({ mock_location: true }) })
    );
    expect(risk.signals.map((s) => s.code)).toEqual(['mock_location']);
    expect(risk.score).toBe(RISK_WEIGHTS.mock_location);
    expect(risk.level).toBe('high');
  });

  it('gives no points for a mock location a browser could not see', () => {
    const risk = locationRisk(
      input({ current: reading({ mock_location: null }) })
    );
    expect(risk.score).toBe(0);
  });

  it('raises impossible travel from the speed the numbers imply', () => {
    const risk = locationRisk(
      input({
        current: reading({ at: '2026-10-12T07:15:00.000Z' }),
        previous: past('2026-10-12', AWAY, '07:00'),
        history: [past('2026-10-12', AWAY, '07:00')],
      })
    );
    const signal = risk.signals.find((s) => s.code === 'impossible_travel');
    expect(signal?.weight).toBe(RISK_WEIGHTS.impossible_travel);
    expect(signal?.evidence.implied_speed_kmh).toBeGreaterThan(
      TARGETS.speed_limit_kmh
    );
    expect(risk.score).toBe(RISK_WEIGHTS.impossible_travel);
    expect(risk.level).toBe('medium');
  });

  it('leaves a jump alone when there were enough hours for it', () => {
    const risk = locationRisk(
      input({
        current: reading({ at: '2026-10-12T08:00:00.000Z' }),
        previous: past('2026-10-11', AWAY, '08:00'),
        history: [past('2026-10-11', AWAY, '08:00')],
      })
    );
    expect(risk.score).toBe(0);
  });

  it('counts the identical point over consecutive distinct days', () => {
    const history = [11, 10, 9, 8, 7].map((day) => past(`2026-10-${day}`));
    const risk = locationRisk(
      input({
        current: reading({ at: '2026-10-12T08:00:00.000Z' }),
        previous: history[0],
        history,
      })
    );
    const signal = risk.signals.find((s) => s.code === 'repeated_coordinates');
    expect(signal?.evidence.identical_days).toBe(5);
    expect(risk.score).toBe(RISK_WEIGHTS.repeated_coordinates);
    expect(risk.level).toBe('medium');
  });

  it('stops the streak at the first different place', () => {
    const history = [
      past('2026-10-11', AWAY),
      past('2026-10-10'),
      past('2026-10-09'),
      past('2026-10-08'),
      past('2026-10-07'),
    ];
    const risk = locationRisk(
      input({
        current: reading({ at: '2026-10-12T08:00:00.000Z' }),
        previous: history[0],
        history,
      })
    );
    expect(risk.signals.map((s) => s.code)).not.toContain(
      'repeated_coordinates'
    );
    expect(risk.level).toBe('low');
  });

  it('keeps the weak signals under the floor on their own', () => {
    const edge = locationRisk(
      input({ current: reading({ distance_m: 145 }) })
    );
    expect(edge.signals.map((s) => s.code)).toEqual(['geofence_edge']);
    expect(edge.score).toBe(RISK_WEIGHTS.geofence_edge);
    expect(edge.score).toBeLessThan(RISK_MEDIUM_FLOOR);
    expect(edge.level).toBe('low');

    const weak = locationRisk(input({ current: reading({ accuracy_m: 80 }) }));
    expect(weak.signals.map((s) => s.code)).toEqual(['weak_accuracy']);
    expect(weak.level).toBe('low');
  });

  it('does not guess a geofence when the company has several', () => {
    const risk = locationRisk(
      input({ current: reading({ distance_m: 145 }), geofence: null })
    );
    expect(risk.score).toBe(0);
  });

  it('adds the weights up, so weak signals matter together', () => {
    const combined = locationRisk(
      input({
        current: reading({
          at: '2026-10-12T07:15:00.000Z',
          accuracy_m: 80,
          distance_m: 145,
        }),
        previous: past('2026-10-12', AWAY, '07:00'),
        history: [past('2026-10-12', AWAY, '07:00')],
      })
    );
    expect(combined.score).toBe(
      RISK_WEIGHTS.impossible_travel +
        RISK_WEIGHTS.geofence_edge +
        RISK_WEIGHTS.weak_accuracy
    );
    expect(combined.level).toBe('high');
  });

  it('uses the company threshold for high, not a hard-coded one', () => {
    const risk = locationRisk(
      input({ current: reading({ accuracy_m: 80 }) }),
      f2Targets({ risk_threshold: 10 })
    );
    expect(risk.score).toBe(RISK_WEIGHTS.weak_accuracy);
    expect(risk.level).toBe('high');
  });

  it('explains every finding in a sentence with the numbers in it', () => {
    const risk = locationRisk(
      input({
        current: reading({ at: '2026-10-12T07:15:00.000Z', accuracy_m: 80 }),
        previous: past('2026-10-12', AWAY, '07:00'),
        history: [past('2026-10-12', AWAY, '07:00')],
      })
    );
    expect(risk.signals.length).toBeGreaterThan(1);
    for (const signal of risk.signals) {
      expect(signal.detail).toMatch(/\d/);
      expect(Object.keys(signal.evidence).length).toBeGreaterThan(0);
    }
  });

  it('writes the finding into an ai_flags row, never onto the log', () => {
    const risk = locationRisk(
      input({ current: reading({ mock_location: true }) })
    );
    const flag = buildLocationRiskFlag({
      id: '33333333-3333-4333-8333-333333333333',
      companyId: COMPANY,
      employeeId: EMPLOYEE,
      risk,
      log: {
        id: '44444444-4444-4444-8444-444444444444',
        work_date: '2026-10-12',
      },
    });
    expect(flag.feature_code).toBe('F2');
    expect(flag.flag_type).toBe(LOCATION_RISK_FLAG_TYPE);
    expect(flag.status).toBe('open');
    expect(flag.severity).toBe('high');
    expect(flag.employee_id).toBe(EMPLOYEE);
    expect(flag.evidence_json).toMatchObject({
      score: RISK_WEIGHTS.mock_location,
      level: 'high',
      attendance_log_id: '44444444-4444-4444-8444-444444444444',
    });
  });
});

describe('F2 sweep over stored logs (Live Mode)', () => {
  it('scores each employee once and queues only the pinned one', () => {
    const outcome = sweep({
      logs: [...pinnedWeek(), ...driftingWeek(OTHER)],
    });
    expect(outcome.scored).toBe(2);
    expect(outcome.flags).toHaveLength(1);
    expect(outcome.audits).toHaveLength(2);
    expect(outcome.flags[0].employee_id).toBe(EMPLOYEE);
    expect(outcome.flags[0].feature_code).toBe('F2');
    expect(outcome.flags[0].flag_type).toBe(LOCATION_RISK_FLAG_TYPE);
    expect(outcome.flags[0].severity).toBe('medium');
    expect(
      (outcome.flags[0].evidence_json as { attendance_log_id: string })
        .attendance_log_id
    ).toBe('pin-12');
    expect(outcome.audits.every((row) => row.feature_code === 'F2')).toBe(true);
  });

  it('does not queue the same employee twice on a second sweep', () => {
    const first = sweep({ logs: pinnedWeek() });
    expect(first.flags).toHaveLength(1);
    const second = sweep({ logs: pinnedWeek(), existingFlags: first.flags });
    expect(second.scored).toBe(0);
    expect(second.flags).toHaveLength(0);
    expect(second.audits).toHaveLength(0);
  });

  it('measures the edge of the fence only when there is one fence', () => {
    const logs = [
      sweepLog('edge-12', '2026-10-12', EDGE, { distance_m: null }),
      sweepLog('edge-11', '2026-10-11', BRANCH),
    ];
    const oneBranch = sweep({ logs });
    expect(oneBranch.audits[0].output_summary).toContain('location risk 15');
    expect(oneBranch.flags).toHaveLength(0);

    const twoBranches = sweep({
      logs,
      branches: [BRANCH, { lat: 24.705, lng: 46.73, radius_m: 120 }],
    });
    expect(twoBranches.audits[0].output_summary).toContain('location risk 0');
  });

  it('audits a low score without raising a flag', () => {
    const outcome = sweep({ logs: driftingWeek() });
    expect(outcome.scored).toBe(1);
    expect(outcome.flags).toHaveLength(0);
    expect(outcome.audits).toHaveLength(1);
    expect(outcome.audits[0].output_summary).toContain('low');
  });

  it('does nothing when the company switched F2 off', () => {
    const outcome = sweep({
      logs: pinnedWeek(),
      settings: withF2Settings({ enabled: false }),
    });
    expect(outcome).toEqual({ scored: 0, flags: [], audits: [] });
  });

  it('applies the company thresholds instead of the defaults', () => {
    const outcome = sweep({
      settings: withF2Settings({
        thresholds_json: { ...f2Targets(), identical_coord_days: 2 },
      }),
      logs: [
        sweepLog('t-12', '2026-10-12', PINNED),
        sweepLog('t-11', '2026-10-11', PINNED),
        sweepLog('t-10', '2026-10-10', PINNED),
      ],
    });
    expect(outcome.flags).toHaveLength(1);
    expect(outcome.flags[0].severity).toBe('medium');
  });

  it('skips an employee whose newest check-in has no position', () => {
    const outcome = sweep({
      logs: [sweepLog('none-13', '2026-10-13', null), ...driftingWeek()],
    });
    expect(outcome.scored).toBe(1);
    expect(outcome.flags).toHaveLength(0);
  });
});

describe('F2 inside Demo Mode (scored at check-in)', () => {
  it('audits a normal check-in without queueing a flag', () => {
    enterDemo('employee');
    const start = getDemoState()!;
    const flagsBefore = start.ai_flags.length;
    const f2AuditsBefore = start.ai_audit_log.filter(
      (row) => row.feature_code === 'F2'
    ).length;

    const state = demoCheckIn({
      lat: BRANCH.lat,
      lng: BRANCH.lng,
      accuracy_m: 10,
      distance_m: 5,
      method: 'gps',
      branch_id: start.branches[0].id,
    });

    expect(state.ai_flags).toHaveLength(flagsBefore);
    expect(
      state.ai_audit_log.filter((row) => row.feature_code === 'F2')
    ).toHaveLength(f2AuditsBefore + 1);
    expect(state.ai_audit_log[0].output_summary).toContain('low');
  });

  it('queues one review flag when a native wrapper reports a mock location', () => {
    enterDemo('employee');
    const start = getDemoState()!;
    const flagsBefore = start.ai_flags.length;
    const notificationsBefore = start.notifications.length;

    const state = demoCheckIn({
      lat: PINNED.lat,
      lng: PINNED.lng,
      accuracy_m: 10,
      distance_m: 8,
      method: 'gps',
      branch_id: start.branches[0].id,
      mock_location: true,
    });

    // The demo ships one example F2 flag, so the finding this check-in
    // added is the one whose evidence names it.
    const logId = state.attendance.find(
      (row) =>
        row.employee_id === state.profile.id &&
        row.work_date === todayInZone()
    )!.id;
    const raised = state.ai_flags.filter(
      (flag) =>
        (flag.evidence_json as { attendance_log_id?: string })
          .attendance_log_id === logId
    );
    expect(state.ai_flags).toHaveLength(flagsBefore + 1);
    expect(raised).toHaveLength(1);
    expect(raised[0].feature_code).toBe('F2');
    expect(raised[0].flag_type).toBe(LOCATION_RISK_FLAG_TYPE);
    expect(raised[0].severity).toBe('high');
    expect(raised[0].reason_text).toMatch(/mock location/i);

    const notified = state.notifications[state.notifications.length - 1];
    expect(state.notifications).toHaveLength(notificationsBefore + 1);
    expect(notified.title).toBe('Check-in pending verification');
  });

  it('never rejects the check-in or edits the log', () => {
    enterDemo('employee');
    const start = getDemoState()!;
    const state = demoCheckIn({
      lat: PINNED.lat,
      lng: PINNED.lng,
      accuracy_m: 10,
      distance_m: 8,
      method: 'gps',
      branch_id: start.branches[0].id,
      mock_location: true,
    });

    const log = state.attendance.find(
      (row) =>
        row.employee_id === state.profile.id &&
        row.work_date === todayInZone()
    );
    expect(log?.status).toBe('present');
    expect(log?.check_in_at).not.toBeNull();
    expect(state.role).toBe('employee');
  });

  it('stays out of the way when the company switched F2 off', () => {
    enterDemo('employee');
    demoUpdateAiSetting('F2', { enabled: false });
    const start = getDemoState()!;
    const flagsBefore = start.ai_flags.length;
    const f2AuditsBefore = start.ai_audit_log.filter(
      (row) => row.feature_code === 'F2'
    ).length;

    const state = demoCheckIn({
      lat: PINNED.lat,
      lng: PINNED.lng,
      accuracy_m: 10,
      distance_m: 8,
      method: 'gps',
      branch_id: start.branches[0].id,
      mock_location: true,
    });

    expect(state.ai_flags).toHaveLength(flagsBefore);
    expect(
      state.ai_audit_log.filter((row) => row.feature_code === 'F2')
    ).toHaveLength(f2AuditsBefore);
    expect(state.notifications).toHaveLength(start.notifications.length);
  });
});
