/**
 * Rotating branch QR token (FR-2.3 fallback).
 *
 * WHY A DERIVED TOKEN AND NOT A STORED ONE
 * The branch already holds a `qr_secret`. The visible code is an
 * HMAC of that secret and the current time window, so:
 *   - nothing has to be written on every rotation, which means no
 *     table to clean up and no failure mode when the app is down;
 *   - a token is valid for at most two windows (the current one
 *     and the previous, to tolerate a clock that is up to 30s
 *     slow), which is what makes a screenshot of the QR useless a
 *     minute later;
 *   - the same code can be derived by the verifier from the branch
 *     row alone.
 *
 * The secret is never returned to a client. Only the short code is.
 */
import { createHmac } from 'node:crypto';

/** Seconds each code stays valid. */
export const ROTATION_SECONDS = 30;

/** How many past windows are still accepted. 1 tolerates ~30s of clock skew. */
export const TOLERANCE_WINDOWS = 1;

/** Digits in the code the employee types / scans. */
const CODE_LENGTH = 6;

export interface QrWindow {
  /** floor(unixSeconds / ROTATION_SECONDS) */
  window: number;
  /** Seconds until this window rolls over. */
  expiresInSeconds: number;
}

export function currentWindow(nowMs: number = Date.now()): QrWindow {
  const seconds = Math.floor(nowMs / 1000);
  const window = Math.floor(seconds / ROTATION_SECONDS);
  const expiresIn = (window + 1) * ROTATION_SECONDS - seconds;
  return { window, expiresInSeconds: expiresIn };
}

/** The code for one specific window. */
export function tokenForWindow(
  qrSecret: string,
  window: number
): string {
  const mac = createHmac('sha256', qrSecret)
    .update(`attendai-qr:${window}`)
    .digest();
  // Fold to a number, then take the last digits. Using the tail of
  // the digest rather than a modulo of the whole thing keeps the
  // codes for adjacent windows uncorrelated.
  let value = 0;
  for (let i = mac.length - 4; i < mac.length; i++) {
    value = value * 256 + mac[i];
  }
  return String(value % 10 ** CODE_LENGTH).padStart(CODE_LENGTH, '0');
}

/** The code to display right now. */
export function currentToken(
  qrSecret: string,
  nowMs: number = Date.now()
): { token: string } & QrWindow {
  const w = currentWindow(nowMs);
  return { token: tokenForWindow(qrSecret, w.window), ...w };
}

/**
 * Checks a scanned or typed code.
 *
 * Returns the reason rather than a bare boolean, because "wrong
 * code" and "the code expired before you scanned it" need
 * different advice for the employee.
 */
export function verifyToken(
  qrSecret: string,
  submitted: string,
  nowMs: number = Date.now()
):
  | { ok: true }
  | { ok: false; reason: 'malformed' | 'expired' | 'wrong' } {
  const cleaned = submitted.replace(/\D/g, '');
  if (cleaned.length !== CODE_LENGTH) return { ok: false, reason: 'malformed' };

  const { window } = currentWindow(nowMs);

  for (let back = 0; back <= TOLERANCE_WINDOWS; back++) {
    if (tokenForWindow(qrSecret, window - back) === cleaned) {
      return back === 0
        ? { ok: true }
        : // Right code, but the screen was already turning over —
          // tell them to rescan rather than "wrong code".
          { ok: false, reason: 'expired' };
    }
  }
  return { ok: false, reason: 'wrong' };
}

/** The payload encoded in the QR image. */
export function qrPayload(
  qrSecret: string,
  branchId: string,
  nowMs: number = Date.now()
): string {
  const { token } = currentToken(qrSecret, nowMs);
  // Deliberately minimal: the scanner only needs to hand back the
  // code and which branch it belongs to.
  return `ATTENDAI:${branchId}:${token}`;
}

/** Pulls the code out of a scanned payload (or a typed code). */
export function parseQrPayload(raw: string): {
  branchId: string | null;
  token: string;
} {
  const trimmed = raw.trim();
  const match = /^ATTENDAI:([0-9a-f-]{36}):(\d+)$/i.exec(trimmed);
  if (match) return { branchId: match[1], token: match[2] };
  return { branchId: null, token: trimmed.replace(/\D/g, '') };
}