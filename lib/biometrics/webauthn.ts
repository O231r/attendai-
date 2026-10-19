'use client';

/**
 * WebAuthn (FR-2.3).
 *
 * WHAT THIS IS NOT: a web app cannot read a fingerprint or a
 * face. WebAuthn asks the phone's secure hardware to confirm
 * "the owner of this device is present", and returns a signature
 * made with a key that never leaves that hardware. The server
 * checks the signature; biometric data is never transmitted and
 * never stored. That is the intended design, and it is also why
 * the check cannot be forged from a stolen database.
 *
 * Every failure returns `ok: false` with a machine-readable
 * `reason` rather than throwing: "no authenticator", "user
 * cancelled" and "signature rejected" are all just "not
 * verified" to the caller, and the reason exists only so the UI
 * can say something useful.
 */
import {
  fromB64url,
  startAuthentication,
  startRegistration,
} from './client';

export type BiometricSupport =
  | 'checking'
  | 'ready'
  | 'no-authenticator'
  | 'insecure-context';

export type BiometricReason =
  | 'unsupported'
  | 'cancelled'
  | 'no-credential'
  | 'invalid-attestation'
  | 'invalid-assertion'
  | 'challenge_expired';

export interface BiometricResult {
  ok: boolean;
  reason?: BiometricReason;
  /** base64url credential id. */
  credentialId?: string;
  /** base64url attestation object — registration only. */
  attestation?: string;
  /** base64url authenticator data — verification only. */
  authenticatorData?: string;
  /** base64url signature — verification only. */
  signature?: string;
  /** base64url user handle — verification only. */
  userHandle?: string;
}

export function b64url(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let out = '';
  for (const b of bytes) out += String.fromCharCode(b);
  return btoa(out).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/**
 * Probe support once and cache it: whether the device has an
 * authenticator cannot change mid-session, and
 * `PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable()`
 * is async, so the cheap synchronous check is used instead.
 */
let cached: BiometricSupport | null = null;

export function detectBiometricSupport(): BiometricSupport {
  if (cached) return cached;
  if (typeof window === 'undefined') return 'checking';
  // WebAuthn requires a secure context. localhost counts as one,
  // so `npm run dev` works but a bare LAN IP will not.
  if (!window.isSecureContext) {
    cached = 'insecure-context';
  } else if (
    typeof window.PublicKeyCredential === 'undefined' ||
    !navigator.credentials
  ) {
    cached = 'no-authenticator';
  } else {
    cached = 'ready';
  }
  return cached;
}

/** Test seam: forget the cached probe. */
export function resetBiometricSupportCache(): void {
  cached = null;
}

/** Enrols this device. Returns what the server needs to store. */
export async function enrollBiometric(
  challengeB64: string,
  user: { id: string; name: string; displayName: string }
): Promise<BiometricResult> {
  if (detectBiometricSupport() !== 'ready') {
    return { ok: false, reason: 'unsupported' };
  }
  try {
    const credential = await startRegistration(challengeB64, user);
    if (!credential) return { ok: false, reason: 'cancelled' };

    const response = credential.response as AuthenticatorAttestationResponse;
    return {
      ok: true,
      credentialId: b64url(credential.rawId),
      attestation: b64url(response.attestationObject),
    };
  } catch (err) {
    return { ok: false, reason: classifyError(err, 'invalid-attestation') };
  }
}

/** Confirms the device owner, signing the server's challenge. */
export async function verifyBiometric(
  challengeB64: string,
  credentialIds: string[]
): Promise<BiometricResult> {
  if (detectBiometricSupport() !== 'ready') {
    return { ok: false, reason: 'unsupported' };
  }
  if (credentialIds.length === 0) {
    return { ok: false, reason: 'no-credential' };
  }
  try {
    const assertion = await startAuthentication(challengeB64, credentialIds);
    if (!assertion) return { ok: false, reason: 'cancelled' };

    const response = assertion.response as AuthenticatorAssertionResponse;
    return {
      ok: true,
      credentialId: b64url(assertion.rawId),
      authenticatorData: b64url(response.authenticatorData),
      signature: b64url(response.signature),
      userHandle: response.userHandle
        ? b64url(response.userHandle)
        : undefined,
    };
  } catch (err) {
    return { ok: false, reason: classifyError(err, 'invalid-assertion') };
  }
}

function classifyError(
  err: unknown,
  fallback: BiometricReason
): BiometricReason {
  const name = (err as { name?: string })?.name ?? '';
  // NotAllowedError covers both "user tapped cancel" and "the
  // OS timed out" — indistinguishable from script, and both mean
  // the same thing here.
  if (name === 'NotAllowedError' || name === 'AbortError') return 'cancelled';
  if (name === 'InvalidStateError') return 'no-credential';
  return fallback;
}

/** Bytes of a base64url blob — used by the server-side verifier. */
export function decodeB64url(value: string): Uint8Array {
  return fromB64url(value);
}