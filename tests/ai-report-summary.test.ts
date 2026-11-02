import { beforeEach, describe, expect, it } from 'vitest';
import {
  computeReportAggregates,
  deterministicSummary,
  f3SystemPrompt,
  f3Targets,
  generateReportSummary,
  numbersRejected,
  parseSummaryParts,
  validateSummaryParts,
  type ReportAggregates,
  type ReportSummaryParts,
} from '@/lib/ai/report-summary';
import { clearAiCache, setActiveProvider, type AiProvider } from '@/lib/ai/provider';
import { defaultThresholds } from '@/lib/ai/rules';
import type { PayrollRow } from '@/lib/payroll/rows';
import type {
  AttendanceLog,
  BreakRow,
  Contract,
  Employee,
  LeaveRequest,
} from '@/lib/supabase/types';

const FROM = '2026-10-04'; // Sunday — Saudi work week starts Sunday
const TO = '2026-10-08'; // Thursday — a five working-day window
const TODAY = '2026-10-12';

function employee(over: Partial<Employee> = {}): Employee {
  return {
    id: 'emp-1',
    company_id: 'co-1',
    full_name: 'Ahmed Saleh',
    full_name_ar: null,
    email: null,
    phone: null,
    role: 'employee',
    department: 'Operations',
    position: null,
    nationality: 'Saudi',
    national_id_iqama: null,
    hire_date: '2024-01-01',
    status: 'active',
    leave_balance: 21,
    base_salary: 6000,
    housing_allowance: 1500,
    transport_allowance: 500,
    other_allowance: 0,
    manager_id: null,
    avatar_url: null,
    whatsapp_opt_out: false,
    created_at: '2024-01-01T00:00:00Z',
    ...over,
  };
}

function log(over: Partial<AttendanceLog> = {}): AttendanceLog {
  return {
    id: 'log-1',
    company_id: 'co-1',
    employee_id: 'emp-1',
    work_date: FROM,
    check_in_at: `${FROM}T07:00:00Z`,
    check_out_at: `${FROM}T15:00:00Z`,
    method: 'gps',
    lat: null,
    lng: null,
    accuracy_m: null,
    distance_m: null,
    status: 'present',
    late_minutes: 0,
    worked_minutes: 480,
    notes: null,
    ...over,
  };
}

function leave(over: Partial<LeaveRequest> = {}): LeaveRequest {
  return {
    id: 'leave-1',
    company_id: 'co-1',
    employee_id: 'emp-3',
    type: 'annual',
    start_date: '2026-10-07',
    end_date: '2026-10-08',
    days: 2,
    reason: null,
    attachment_url: null,
    status: 'approved',
    decided_by: null,
    decided_at: null,
    decision_note: null,
    created_at: '2026-10-01T00:00:00Z',
    ...over,
  };
}

function breakRow(over: Partial<BreakRow> = {}): BreakRow {
  return {
    id: 'break-1',
    company_id: 'co-1',
    employee_id: 'emp-1',
    work_date: FROM,
    started_at: `${FROM}T12:00:00Z`,
    ended_at: `${FROM}T12:25:00Z`,
    ...over,
  };
}

function contract(over: Partial<Contract> = {}): Contract {
  return {
    id: 'contract-1',
    company_id: 'co-1',
    employee_id: 'emp-1',
    type: 'fixed',
    start_date: '2026-01-01',
    end_date: '2026-11-01',
    probation_days: 90,
    document_url: null,
    status: 'active',
    renewal_notified_at: null,
    ...over,
  };
}

function payrollRow(over: Partial<PayrollRow> = {}): PayrollRow {
  return {
    employeeId: 'emp-1',
    employeeName: 'Ahmed Saleh',
    base: 6000,
    allowances: 2000,
    overtime: 0,
    deductions: 0,
    gosiEmployee: 225,
    net: 7775,
    status: 'draft',
    ...over,
  } as PayrollRow;
}

/**
 * 3 active employees, 5 working days (Sun 10-04 to Thu 10-08; Fri/Sat off):
 *   Ahmed  present all five days, on time
 *   Sara   present Sun-Tue at 10/20/30 min late, absent Wed-Thu
 *   Khalid present Sun-Mon at 600 min (4 h overtime), absent Tue, leave Wed-Thu
 * Previous 5-day window (Tue 09-29 to Sat 10-03, 3 working days each):
 *   3 of 9 person-days present (33.3%).
 */
function fixture(over: Partial<Parameters<typeof computeReportAggregates>[0]> = {}) {
  const employees = [
    employee(),
    employee({ id: 'emp-2', full_name: 'Sara Nasser' }),
    employee({ id: 'emp-3', full_name: 'Khalid Fahd', department: 'Sales' }),
  ];
  const logs = [
    ...['04', '05', '06', '07', '08'].map((day) =>
      log({
        employee_id: 'emp-1',
        work_date: `2026-10-${day}`,
        check_in_at: `2026-10-${day}T07:00:00Z`,
        check_out_at: `2026-10-${day}T15:00:00Z`,
      })
    ),
    ...[['04', 10], ['05', 20], ['06', 30]].map(([day, late]) =>
      log({
        employee_id: 'emp-2',
        work_date: `2026-10-${day}`,
        check_in_at: `2026-10-${day}T07:00:00Z`,
        check_out_at: `2026-10-${day}T15:00:00Z`,
        late_minutes: late as number,
        status: 'late',
      })
    ),
    ...['04', '05'].map((day) =>
      log({
        employee_id: 'emp-3',
        work_date: `2026-10-${day}`,
        check_in_at: `2026-10-${day}T07:00:00Z`,
        check_out_at: `2026-10-${day}T17:00:00Z`,
        worked_minutes: 600,
      })
    ),
    log({
      employee_id: 'emp-1',
      work_date: '2026-09-30',
      check_in_at: '2026-09-30T07:00:00Z',
      check_out_at: '2026-09-30T15:00:00Z',
    }),
    log({
      employee_id: 'emp-1',
      work_date: '2026-10-01',
      check_in_at: '2026-10-01T07:00:00Z',
      check_out_at: '2026-10-01T15:00:00Z',
    }),
    log({
      employee_id: 'emp-2',
      work_date: '2026-10-01',
      check_in_at: '2026-10-01T07:00:00Z',
      check_out_at: '2026-10-01T15:00:00Z',
    })
  ];

  return computeReportAggregates({
    kind: 'monthly',
    employees,
    logs,
    leaves: [
      leave(),
      leave({
        id: 'leave-2',
        employee_id: 'emp-2',
        start_date: '2026-10-08',
        end_date: '2026-10-08',
        days: 1,
        status: 'pending',
      }),
    ],
    breaks: [
      breakRow(),
      breakRow({
        id: 'break-2',
        work_date: '2026-10-06',
        started_at: '2026-10-06T12:00:00Z',
        ended_at: '2026-10-06T12:35:00Z',
      }),
    ],
    contracts: [
      contract(),
      contract({ id: 'contract-2', employee_id: 'emp-2', end_date: '2027-12-31' }),
    ],
    payroll: [payrollRow()],
    from: FROM,
    to: TO,
    todayIso: TODAY,
    ...over,
  });
}

const OPTIONS = {
  id: '00000000-0000-4000-8000-0000000000f3',
  companyId: 'co-1',
  userId: 'emp-1',
  role: 'manager',
  language: 'en' as const,
  nowIso: '2026-10-12T09:00:00Z',
};

function summaryText(parts: ReportSummaryParts): string {
  return [
    parts.headline,
    ...parts.key_findings,
    ...parts.risks,
    ...parts.suggested_actions,
  ].join(' ');
}

beforeEach(() => {
  setActiveProvider(null);
  clearAiCache();
});

describe('F3 aggregates (spec: aggregates only, previous period included)', () => {
  it('reduces the window to period totals', () => {
    const a = fixture();
    expect(a.period).toEqual({
      from: FROM,
      to: TO,
      previous_from: '2026-09-29',
      previous_to: '2026-10-03',
      working_days: 5,
      days: 5,
    });
    expect(a.headcount_active).toBe(3);
    expect(a.attendance.scheduled_person_days).toBe(15);
    expect(a.attendance.present_person_days).toBe(10);
    expect(a.attendance.leave_person_days).toBe(2);
    expect(a.attendance.absent_person_days).toBe(3);
    expect(a.attendance.rate_pct).toBe(66.7);
    expect(a.attendance.previous_rate_pct).toBe(33.3);
    expect(a.attendance.rate_change_points).toBe(33.4);
    expect(a.lateness).toEqual({
      incidents: 3,
      total_minutes: 60,
      average_minutes: 20,
    });
    expect(a.hours).toEqual({
      worked: 84,
      overtime: 4,
      overtime_share_pct: 4.8,
      previous_overtime: 0,
    });
    expect(a.breaks).toEqual({ logged: 2, average_minutes: 30 });
    expect(a.leave).toEqual({ days_used: 2, pending_requests: 1 });
    expect(a.contracts).toEqual({ on_file: 2, expiring_within_alert_days: 1 });
    expect(a.payroll).toEqual({ rows: 1, net_total: 7775 });
  });

  it('names the strongest and weakest team, never a person', () => {
    const a = fixture();
    expect(a.teams.best?.department).toBe('Operations');
    expect(a.teams.best?.rate_pct).toBe(80);
    expect(a.teams.worst?.department).toBe('Sales');
    expect(a.teams.worst?.rate_pct).toBe(40);
    const json = JSON.stringify(a);
    for (const name of ['Ahmed Saleh', 'Sara Nasser', 'Khalid Fahd']) {
      expect(json).not.toContain(name);
    }
  });

  it('keeps one department out of the comparison instead of ranking alone', () => {
    const a = fixture({
      employees: [employee(), employee({ id: 'emp-2', department: 'Operations' })],
    });
    expect(a.teams.best).toBeNull();
    expect(a.teams.worst).toBeNull();
  });

  it('reads the thresholds from ai_settings (spec §0.3)', () => {
    expect(f3Targets(defaultThresholds('F3')).attendance_target_pct).toBe(90);
    const a = fixture({
      thresholds: { ...defaultThresholds('F3'), attendance_target_pct: 60 },
    });
    expect(a.targets.attendance_target_pct).toBe(60);
    expect(a.targets.renewal_alert_days).toBe(90);
  });

  it('produces no comparison when the previous window is empty', () => {
    // Sunday–Monday, so the two days before it are the Friday/Saturday weekend.
    const a = fixture({ from: '2026-10-04', to: '2026-10-05' });
    expect(a.attendance.previous_rate_pct).toBeNull();
    expect(a.attendance.rate_change_points).toBeNull();
  });
});

describe('F3 deterministic narrative', () => {
  it('says something in both languages and stays inside the given numbers', () => {
    const a = fixture();
    for (const language of ['en', 'ar'] as const) {
      const parts = deterministicSummary(a, language);
      expect(parts.headline).not.toBe('');
      expect(parts.key_findings.length).toBeGreaterThanOrEqual(3);
      expect(parts.key_findings.length).toBeLessThanOrEqual(5);
      expect(parts.risks.length).toBeLessThanOrEqual(3);
      expect(parts.suggested_actions.length).toBeGreaterThan(0);
      expect(validateSummaryParts(parts, a).ok).toBe(true);
    }
  });

  it('never puts an employee name in the report summary', () => {
    const a = fixture();
    for (const language of ['en', 'ar'] as const) {
      const text = summaryText(deterministicSummary(a, language));
      for (const name of ['Ahmed Saleh', 'Sara Nasser', 'Khalid Fahd', 'emp-']) {
        expect(text).not.toContain(name);
      }
    }
  });

  it('raises only the risks the thresholds actually cross', () => {
    const strict = deterministicSummary(fixture(), 'en');
    expect(strict.risks.join(' ')).toContain('66.7%');
    expect(strict.risks.length).toBe(3);

    const loose = deterministicSummary(
      fixture({ thresholds: { attendance_target_pct: 60 } }),
      'en'
    );
    expect(loose.risks.join(' ')).not.toContain('below the 60% guide');
  });

  it('writes quoted counts as English, not as raw number plus noun', () => {
    const parts = deterministicSummary(
      fixture({
        employees: [employee()],
        logs: [log()],
        leaves: [],
        breaks: [],
        from: FROM,
        to: FROM,
      }),
      'en'
    );
    expect(parts.headline).toContain('1 working day');
    expect(parts.headline).toContain('1 active employee');
    expect(parts.key_findings.join(' ')).not.toMatch(/1 (?:days|hours|starts)\b/);
  });

  it('still writes a headline for a company with no rows', () => {
    const parts = deterministicSummary(
      fixture({
        employees: [employee({ status: 'inactive' })],
        logs: [],
        contracts: [],
        leaves: [],
        breaks: [],
        payroll: [],
      }),
      'en'
    );
    expect(parts.headline).toContain(FROM);
    expect(parts.key_findings).toEqual([]);
  });
});

describe('F3 number validation (acceptance: every number exists in the input)', () => {
  it('rejects an invented number and names it', () => {
    const a = fixture();
    const invented: ReportSummaryParts = {
      headline: 'Attendance ran at 97% over the period.',
      key_findings: ['a', 'b', 'c'],
      risks: [],
      suggested_actions: [],
    };
    expect(validateSummaryParts(invented, a).ok).toBe(false);
    expect(numbersRejected(invented, a)).toEqual(['97']);
  });

  it('accepts display rounding and Arabic-Indic digits', () => {
    const a = fixture();
    const rounded: ReportSummaryParts = {
      headline: 'Attendance ran at 67% over ٥ working days.',
      key_findings: ['a', 'b', 'c'],
      risks: [],
      suggested_actions: [],
    };
    expect(validateSummaryParts(rounded, a).ok).toBe(true);
  });

  it('rejects invented numbers even when they look like dates', () => {
    const a = fixture();
    const parts: ReportSummaryParts = {
      headline: 'Attendance held from 2026-10-05 to 2026-12-31.',
      key_findings: ['a', 'b', 'c'],
      risks: [],
      suggested_actions: [],
    };
    expect(numbersRejected(parts, a)).toContain('31');
  });
});

describe('F3 provider output parsing', () => {
  it('reads JSON out of a fenced answer', () => {
    const parsed = parseSummaryParts(
      '```json\n{"headline":"H","key_findings":["1","2","3"],"risks":["r"],"suggested_actions":[]}\n```'
    );
    expect(parsed).toEqual({
      headline: 'H',
      key_findings: ['1', '2', '3'],
      risks: ['r'],
      suggested_actions: [],
    });
  });

  it('refuses anything that is not the spec shape', () => {
    expect(parseSummaryParts('no json here')).toBeNull();
    expect(parseSummaryParts('{"headline":"H","key_findings":["1"]}')).toBeNull();
    expect(
      parseSummaryParts(
        '{"headline":"","key_findings":["1","2","3"],"risks":"nope","suggested_actions":[]}'
      )
    ).toBeNull();
  });

  it('caps the bullet counts the prompt asked for', () => {
    const parsed = parseSummaryParts(
      JSON.stringify({
        headline: 'H',
        key_findings: ['1', '2', '3', '4', '5', '6', '7'],
        risks: ['a', 'b', 'c', 'd'],
        suggested_actions: ['x', 'y', 'z', 'w'],
      })
    );
    expect(parsed?.key_findings.length).toBe(5);
    expect(parsed?.risks.length).toBe(3);
    expect(parsed?.suggested_actions.length).toBe(3);
  });

  it('uses the spec prompt with the language resolved', () => {
    expect(f3SystemPrompt('ar')).toContain('in Arabic');
    expect(f3SystemPrompt('en')).toContain('Do not invent numbers.');
    expect(f3SystemPrompt('en')).toContain('headline (1 sentence)');
  });
});

describe('F3 generation, Local Mode and Live Mode through one path', () => {
  it('falls back to the deterministic summary when no provider is registered', async () => {
    const result = await generateReportSummary(fixture(), OPTIONS);
    expect(result.summary?.source).toBe('rules');
    expect(result.summary?.model).toBe('rules');
    expect(result.note).toBeNull();
    expect(result.audit.feature_code).toBe('F3');
    expect(result.audit.status).toBe('fallback');
    expect(result.audit.company_id).toBe('co-1');
  });

  it('uses a provider answer that only quotes supplied numbers', async () => {
    let calls = 0;
    const provider: AiProvider = async () => {
      calls += 1;
      return {
        text: JSON.stringify(deterministicSummary(fixture(), 'en')),
        model: 'humain-test',
        status: 'ok',
        latencyMs: 120,
      };
    };
    setActiveProvider(provider);
    const result = await generateReportSummary(fixture(), OPTIONS);
    expect(calls).toBe(1);
    expect(result.summary?.source).toBe('ai');
    expect(result.summary?.model).toBe('humain-test');
    expect(result.note).toBeNull();
    expect(result.audit.status).toBe('ok');
    expect(result.audit.latency_ms).toBe(120);
  });

  it('rejects an invented number, retries once, then keeps the local summary', async () => {
    let calls = 0;
    const provider: AiProvider = async () => {
      calls += 1;
      return {
        text: JSON.stringify({
          headline: `Attendance ran at ${90 + calls}% over the period.`,
          key_findings: ['a', 'b', 'c'],
          risks: [],
          suggested_actions: [],
        }),
        model: 'humain-test',
        status: 'ok',
        latencyMs: 40,
      };
    };
    setActiveProvider(provider);
    const result = await generateReportSummary(fixture(), OPTIONS);
    expect(calls).toBe(2);
    expect(result.summary?.source).toBe('rules');
    expect(result.note).toBe('numbers_rejected');
    expect(result.audit.status).toBe('fallback');
  });

  it('keeps a corrected second answer', async () => {
    let calls = 0;
    const provider: AiProvider = async () => {
      calls += 1;
      if (calls === 1) {
        return {
          text: JSON.stringify({
            headline: 'Attendance ran at 99% over the period.',
            key_findings: ['a', 'b', 'c'],
            risks: [],
            suggested_actions: [],
          }),
          model: 'humain-test',
          status: 'ok',
          latencyMs: 30,
        };
      }
      return {
        text: JSON.stringify(deterministicSummary(fixture(), 'en')),
        model: 'humain-test',
        status: 'ok',
        latencyMs: 50,
      };
    };
    setActiveProvider(provider);
    const result = await generateReportSummary(fixture(), OPTIONS);
    expect(calls).toBe(2);
    expect(result.summary?.source).toBe('ai');
    expect(result.note).toBeNull();
  });

  it('treats an unusable or failing provider as a logged fallback, never a blocked report', async () => {
    setActiveProvider(async () => ({
      text: 'Sorry, I cannot summarise this.',
      model: 'humain-test',
      status: 'ok',
      latencyMs: 10,
    }));
    const unparseable = await generateReportSummary(fixture(), OPTIONS);
    expect(unparseable.summary?.source).toBe('rules');
    expect(unparseable.note).toBe('provider_fallback');

    setActiveProvider(async () => {
      throw new Error('provider_down');
    });
    clearAiCache();
    const broken = await generateReportSummary(fixture(), {
      ...OPTIONS,
      language: 'ar',
    });
    expect(broken.summary?.source).toBe('rules');
    expect(broken.summary?.language).toBe('ar');
    expect(broken.note).toBe('provider_fallback');
    expect(broken.audit.status).toBe('fallback');
  });

  it('writes no summary for a period with no data', async () => {
    const empty: ReportAggregates = fixture({
      employees: [employee({ status: 'inactive' })],
      logs: [],
      contracts: [],
      leaves: [],
      breaks: [],
      payroll: [],
    });
    const result = await generateReportSummary(empty, OPTIONS);
    expect(result.summary).toBeNull();
    expect(result.note).toBe('no_data');
  });

  it('carries the window and the actor into the audit row', async () => {
    const result = await generateReportSummary(fixture(), {
      ...OPTIONS,
      role: 'owner',
    });
    expect(result.audit.input_summary).toContain('monthly');
    expect(result.audit.input_summary).toContain(`${FROM}..${TO}`);
    expect(result.audit.role).toBe('owner');
    expect(result.audit.user_id).toBe('emp-1');
    expect(result.summary?.period_from).toBe(FROM);
    expect(result.summary?.generated_at).toBe(OPTIONS.nowIso);
  });
});
