/**
 * F2 — GPS spoofing / location risk (AI Features Spec, F2).
 *
 * The rule this module exists to enforce: a check-in is a claim about
 * where a person was, and claims can be checked against each other.
 * Nothing here rejects a check-in or changes attendance status. It
 * produces a score and the reasons behind it, and a reason the manager
 * cannot read is a reason that does not get reported — the spec is
 * human-in-the-loop (§0.1.1), so the only output path is `ai_flags`,
 * which a person reviews.
 *
 * What a browser can and cannot see, stated plainly:
 * - `CoordinatesManager` (iOS) reports mock locations to a native app,
 *   and Android exposes `isFromMockProvider` — a web page sees neither.
 *   `mock_location` is therefore only ever set by a native wrapper that
 *   hands the flag over; on the web it stays null and never adds points.
 * - No stable device id exists for a website, so this module does not
 *   claim to detect a new device. Anything that wants that needs a
 *   column to remember devices in, which this app does not have.
 *
 * The signals that do work from a normal check-in are behavioural:
 * coordinates that cannot be reached in the time available, the same
 * point repeated for days, a reading pinned to the edge of the geofence
 * and an accuracy figure that is implausible. Those are what gets
 * scored, and every one of them is explainable in one sentence.
 */
import { haversineMeters } from '@/components/home/haversine';
import { buildAiAuditEntry } from '@/lib/ai/audit';
import {
  aiFeatureEnabled,
  buildAiFlag,
  thresholdsFor,
  type AiSeverity,
  type AiThresholds,
} from '@/lib/ai/rules';
import type {
  AiAuditRow,
  AiFlagRow,
  AiSettingRow,
} from '@/lib/supabase/types';

export const LOCATION_RISK_REASONS = [
  'mock_location',
  'impossible_travel',
  'repeated_coordinates',
  'geofence_edge',
  'weak_accuracy',
] as const;

export type LocationRiskReason = (typeof LOCATION_RISK_REASONS)[number];

/**
 * Points per signal, in one place so the numbers a manager reviews can
 * be read next to the rule that produced them. The scale is set so a
 * reported mock location is enough on its own to reach "high", the two
 * behavioural signals each reach "medium" alone, and the two weak
 * signals (edge of the fence, poor accuracy) only matter together with
 * something else — a manager shown every imprecise GPS reading stops
 * reading the queue.
 */
export const RISK_WEIGHTS: Record<LocationRiskReason, number> = {
  mock_location: 65,
  impossible_travel: 40,
  repeated_coordinates: 30,
  geofence_edge: 15,
  weak_accuracy: 10,
};

/** Above the company's F2 threshold is high; above this is medium. */
export const RISK_MEDIUM_FLOOR = 30;

/** Two points this far apart are the same reading, not two places. */
const SAME_PLACE_METERS = 15;

export interface F2Targets {
  speed_limit_kmh: number;
  identical_coord_days: number;
  edge_distance_m: number;
  accuracy_suspect_m: number;
  risk_threshold: number;
}

const F2_DEFAULTS: F2Targets = {
  speed_limit_kmh: 140,
  identical_coord_days: 5,
  edge_distance_m: 15,
  accuracy_suspect_m: 50,
  risk_threshold: 60,
};

function numberOr(value: AiThresholds[string] | undefined, fallback: number) {
  return typeof value === 'number' && Number.isFinite(value) && value > 0
    ? value
    : fallback;
}

export function f2Targets(thresholds: AiThresholds = {}): F2Targets {
  return {
    speed_limit_kmh: numberOr(
      thresholds.speed_limit_kmh,
      F2_DEFAULTS.speed_limit_kmh
    ),
    identical_coord_days: Math.round(
      numberOr(
        thresholds.identical_coord_days,
        F2_DEFAULTS.identical_coord_days
      )
    ),
    edge_distance_m: numberOr(
      thresholds.edge_distance_m,
      F2_DEFAULTS.edge_distance_m
    ),
    accuracy_suspect_m: numberOr(
      thresholds.accuracy_suspect_m,
      F2_DEFAULTS.accuracy_suspect_m
    ),
    risk_threshold: numberOr(
      thresholds.risk_threshold,
      F2_DEFAULTS.risk_threshold
    ),
  };
}

export interface LocationReading {
  lat: number;
  lng: number;
  accuracy_m: number;
  /** ISO timestamp of the reading. */
  at: string;
  /** A native wrapper can say the OS reported a mock location. */
  mock_location?: boolean | null;
  /**
   * Distance to the branch the check-in was validated against, when it
   * is already known (the attendance log stores it). Cheaper and truer
   * than recomputing it from whichever branch happens to be first.
   */
  distance_m?: number | null;
}

export interface Geofence {
  lat: number;
  lng: number;
  radius_m: number;
}

/** One earlier check-in of the same employee, already saved. */
export interface PastReading {
  work_date: string;
  check_in_at: string | null;
  lat: number | null;
  lng: number | null;
}

export interface LocationRiskInput {
  current: LocationReading;
  geofence: Geofence | null;
  /** Most recent earlier check-in; the trip the distance is judged against. */
  previous: PastReading | null;
  /** Earlier days of the same employee, newest first, current excluded. */
  history: PastReading[];
}

export interface LocationRiskSignal {
  code: LocationRiskReason;
  weight: number;
  /** One sentence, with the measured numbers in it. */
  detail: string;
  evidence: Record<string, number | string | boolean>;
}

export interface LocationRisk {
  score: number;
  level: AiSeverity;
  signals: LocationRiskSignal[];
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function isFiniteCoordinate(lat: number, lng: number): boolean {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    Math.abs(lat) <= 90 &&
    Math.abs(lng) <= 180
  );
}

/**
 * Distinct calendar days, counted backwards from the check-in being
 * scored, whose coordinates land on the same point as it. A frozen
 * spoofed location repeats to the metre; a real commute does not.
 */
function repeatedCoordinateDays(
  current: LocationReading,
  history: PastReading[],
  today: string
): { days: string[]; distance_m: number } {
  const days: string[] = [];
  let closest = 0;
  const seen = new Set<string>([today]);

  for (const past of history) {
    if (past.lat == null || past.lng == null) continue;
    if (!isFiniteCoordinate(past.lat, past.lng)) continue;
    const distance = haversineMeters(
      current.lat,
      current.lng,
      past.lat,
      past.lng
    );
    if (distance > SAME_PLACE_METERS) break;
    if (seen.has(past.work_date)) continue;
    seen.add(past.work_date);
    days.push(past.work_date);
    closest = Math.max(closest, distance);
  }
  return { days, distance_m: round1(closest) };
}

export function locationRisk(
  input: LocationRiskInput,
  targets: F2Targets = f2Targets()
): LocationRisk {
  const { current, geofence, previous, history } = input;
  const signals: LocationRiskSignal[] = [];

  if (current.mock_location === true) {
    signals.push({
      code: 'mock_location',
      weight: RISK_WEIGHTS.mock_location,
      detail:
        'The device reported this position as a mock location (only a native wrapper can know this).',
      evidence: { mock_location: true },
    });
  }

  if (
    previous?.check_in_at &&
    previous.lat != null &&
    previous.lng != null &&
    isFiniteCoordinate(previous.lat, previous.lng)
  ) {
    const hours =
      (new Date(current.at).getTime() -
        new Date(previous.check_in_at).getTime()) /
      3_600_000;
    const km =
      haversineMeters(current.lat, current.lng, previous.lat, previous.lng) /
      1000;
    if (hours > 0 && hours < 24) {
      const speed_kmh = km / hours;
      if (speed_kmh > targets.speed_limit_kmh) {
        signals.push({
          code: 'impossible_travel',
          weight: RISK_WEIGHTS.impossible_travel,
          detail: `${round1(km)} km in ${round1(hours * 60)} minutes would be ${round1(
            speed_kmh
          )} km/h, over the ${targets.speed_limit_kmh} km/h limit.`,
          evidence: {
            distance_km: round1(km),
            minutes: round1(hours * 60),
            implied_speed_kmh: round1(speed_kmh),
            speed_limit_kmh: targets.speed_limit_kmh,
          },
        });
      }
    }
  }

  const today = current.at.slice(0, 10);
  const repeated = repeatedCoordinateDays(current, history, today);
  if (repeated.days.length >= targets.identical_coord_days) {
    signals.push({
      code: 'repeated_coordinates',
      weight: RISK_WEIGHTS.repeated_coordinates,
      detail: `The same coordinates were used on ${repeated.days.length} days in a row, closest ${
        repeated.distance_m
      } m apart.`,
      evidence: {
        identical_days: repeated.days.length,
        required_days: targets.identical_coord_days,
        closest_m: repeated.distance_m,
      },
    });
  }

  if (geofence) {
    const distance_m =
      current.distance_m ??
      haversineMeters(current.lat, current.lng, geofence.lat, geofence.lng);
    const insideBy = geofence.radius_m - distance_m;
    if (insideBy >= 0 && insideBy < targets.edge_distance_m) {
      signals.push({
        code: 'geofence_edge',
        weight: RISK_WEIGHTS.geofence_edge,
        detail: `Checked in ${round1(
          insideBy
        )} m inside the branch boundary, which is the edge of the geofence.`,
        evidence: {
          inside_by_m: round1(insideBy),
          edge_distance_m: targets.edge_distance_m,
          radius_m: geofence.radius_m,
        },
      });
    }
  }

  if (current.accuracy_m >= targets.accuracy_suspect_m) {
    signals.push({
      code: 'weak_accuracy',
      weight: RISK_WEIGHTS.weak_accuracy,
      detail: `The reading claims ${Math.round(
        current.accuracy_m
      )} m of accuracy, above the ${targets.accuracy_suspect_m} m this company trusts.`,
      evidence: {
        accuracy_m: Math.round(current.accuracy_m),
        suspect_above_m: targets.accuracy_suspect_m,
      },
    });
  }

  const score = signals.reduce((sum, signal) => sum + signal.weight, 0);
  const level: AiSeverity =
    score >= targets.risk_threshold
      ? 'high'
      : score >= RISK_MEDIUM_FLOOR
        ? 'medium'
        : 'low';

  return { score, level, signals };
}

/** One flag type per check-in risk, so the queue and the dedupe stay simple. */
export const LOCATION_RISK_FLAG_TYPE = 'location_risk';

/** Compact wording for the review queue; the numbers stay in evidence. */
export function locationRiskReasonText(risk: LocationRisk): string {
  return risk.signals.map((signal) => signal.detail).join(' ');
}

// ---------------------------------------------------------------------------
// Live Mode: the same score, computed when a manager asks for it.
//
// An employee's session cannot read the company's thresholds or write
// flags (both are manager-only tables under RLS), so Live Mode does not
// score at the moment of check-in. `planLocationRiskSweep` runs the
// identical rules over the stored logs, which is why the logic lives
// here rather than in a database trigger.
// ---------------------------------------------------------------------------

export interface RiskSweepLog {
  id: string;
  employee_id: string;
  work_date: string;
  check_in_at: string | null;
  lat: number | null;
  lng: number | null;
  accuracy_m: number | null;
  distance_m: number | null;
  method: string | null;
}

export interface RiskSweepBranch {
  lat: number;
  lng: number;
  radius_m: number;
}

export interface PlanLocationRiskSweepInput {
  companyId: string;
  /** Logs from the window being reviewed, any order. */
  logs: RiskSweepLog[];
  branches: RiskSweepBranch[];
  settings: AiSettingRow[];
  /** Existing F2 flags, so a sweep never queues the same check-in twice. */
  existingFlags: AiFlagRow[];
  idFor: () => string;
  nowIso?: string;
}

export interface LocationRiskSweep {
  scored: number;
  flags: AiFlagRow[];
  audits: AiAuditRow[];
}

export function f2TargetsFor(settings: AiSettingRow[]): F2Targets {
  return f2Targets(thresholdsFor(settings, 'F2'));
}

/**
 * The flag and the audit row a score produces. Both modes build them
 * here, so a Local Mode queue and a Live Mode queue show a manager the
 * same evidence for the same numbers.
 */
export function buildLocationRiskFlag(options: {
  id: string;
  companyId: string;
  employeeId: string;
  risk: LocationRisk;
  log: { id: string; work_date: string };
  nowIso?: string;
}): AiFlagRow {
  return buildAiFlag({
    id: options.id,
    companyId: options.companyId,
    employeeId: options.employeeId,
    feature: 'F2',
    flagType: LOCATION_RISK_FLAG_TYPE,
    severity: options.risk.level,
    reasonText: locationRiskReasonText(options.risk),
    evidence: {
      score: options.risk.score,
      level: options.risk.level,
      work_date: options.log.work_date,
      attendance_log_id: options.log.id,
      signals: options.risk.signals.map((signal) => ({
        code: signal.code,
        weight: signal.weight,
        ...signal.evidence,
      })),
    },
    nowIso: options.nowIso,
  });
}

export function buildLocationRiskAudit(options: {
  id: string;
  companyId: string;
  employeeId: string;
  role: string | null;
  risk: LocationRisk;
  log: { work_date: string; method: string | null };
  nowIso?: string;
}): AiAuditRow {
  return buildAiAuditEntry({
    id: options.id,
    companyId: options.companyId,
    feature: 'F2',
    userId: options.employeeId,
    role: options.role,
    inputSummary: `check-in ${options.log.work_date} (${
      options.log.method ?? 'gps'
    })`,
    outputSummary: `location risk ${options.risk.score} — ${options.risk.level}`,
    modelUsed: 'rules',
    status: 'ok',
    occurredAt: options.nowIso,
  });
}

export function planLocationRiskSweep(
  input: PlanLocationRiskSweepInput
): LocationRiskSweep {
  const empty: LocationRiskSweep = { scored: 0, flags: [], audits: [] };
  if (!aiFeatureEnabled(input.settings, 'F2')) return empty;
  const targets = f2TargetsFor(input.settings);
  const now = input.nowIso ?? new Date().toISOString();

  const alreadyFlagged = new Set(
    input.existingFlags
      .filter(
        (flag) =>
          flag.feature_code === 'F2' &&
          flag.flag_type === LOCATION_RISK_FLAG_TYPE
      )
      .map(
        (flag) =>
          String(
            (flag.evidence_json as { attendance_log_id?: unknown } | null)
              ?.attendance_log_id ?? ''
          )
      )
      .filter(Boolean)
  );

  // attendance_logs stores the distance but not which branch it was
  // measured against, so the edge rule only runs on a single-branch
  // company; with several fences the radius is unknown.
  const geofence =
    input.branches.length === 1 ? input.branches[0] : null;

  const byEmployee = new Map<string, RiskSweepLog[]>();
  for (const log of input.logs) {
    const list = byEmployee.get(log.employee_id) ?? [];
    list.push(log);
    byEmployee.set(log.employee_id, list);
  }

  const flags: AiFlagRow[] = [];
  const audits: AiAuditRow[] = [];
  let scored = 0;

  for (const [employeeId, list] of byEmployee) {
    const history = list
      .filter((log) => log.check_in_at && log.id)
      .sort((a, b) => b.work_date.localeCompare(a.work_date));
    const newest = history.find(
      (log) => log.lat != null && log.lng != null
    );
    if (!newest?.check_in_at || newest.lat == null || newest.lng == null) {
      continue;
    }
    // One finding per employee per window. Without this, a second sweep
    // would score the day *before* the flagged one and queue the same
    // story again, one check-in at a time.
    if (history.some((log) => alreadyFlagged.has(log.id))) continue;
    scored += 1;

    const earlier = history.filter(
      (log) => log.id !== newest.id && log.work_date < newest.work_date
    );
    const risk = locationRisk(
      {
        current: {
          lat: Number(newest.lat),
          lng: Number(newest.lng),
          accuracy_m: Number(newest.accuracy_m ?? 0),
          at: newest.check_in_at,
          distance_m:
            newest.distance_m == null ? null : Number(newest.distance_m),
        },
        geofence,
        previous: earlier[0] ?? null,
        history: earlier,
      },
      targets
    );

    audits.push(
      buildLocationRiskAudit({
        id: input.idFor(),
        companyId: input.companyId,
        employeeId,
        role: 'manager',
        risk,
        log: newest,
        nowIso: now,
      })
    );

    if (risk.level === 'low') continue;
    flags.push(
      buildLocationRiskFlag({
        id: input.idFor(),
        companyId: input.companyId,
        employeeId,
        risk,
        log: newest,
        nowIso: now,
      })
    );
  }

  return { scored, flags, audits };
}
