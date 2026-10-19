'use client';

/**
 * The only two places in the app that touch `navigator.credentials`.
 *
 * Kept in one file because both directions need the same
 * base64url <-> ArrayBuffer conversion, and because every call
 * site should have to come through here rather than hand-rolling
 * a credential request and getting a field wrong.
 */

/**
 * base64url -> bytes. WebAuthn wants raw buffers, not strings.
 *
 * The `ArrayBuffer` type parameter matters: TypeScript 5.7+ made
 * `Uint8Array` generic over its backing buffer, and the DOM lib
 * only accepts a view over a plain `ArrayBuffer`, not one over a
 * `SharedArrayBuffer`. Left unannotated, this returns
 * `Uint8Array<ArrayBufferLike>` and fails to type-check at every
 * call site.
 */
export function fromB64url(value: string): Uint8Array<ArrayBuffer> {
  const padded = value.replace(/-/g, '+').replace(/_/g, '/');
  const binary = atob(
    padded.padEnd(padded.length + ((4 - (padded.length % 4)) % 4), '=')
  );
  const bytes = new Uint8Array(new ArrayBuffer(binary.length));
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

/**
 * Enrols this device. `attestation: 'none'` is deliberate: it
 * keeps the request anonymous (no device fingerprint is sent to
 * us), which is all this app needs — it verifies possession, not
 * the manufacturer's identity.
 */
export async function startRegistration(
  challengeB64: string,
  user: { id: string; name: string; displayName: string }
): Promise<PublicKeyCredential | null> {
  const raw = await navigator.credentials.create({
    publicKey: {
      challenge: fromB64url(challengeB64),
      rp: { name: 'AttendAI' },
      user: {
        id: fromB64url(user.id),
        name: user.name,
        displayName: user.displayName,
      },
      pubKeyCredParams: [
        { type: 'public-key', alg: -7 }, // ES256
        { type: 'public-key', alg: -257 }, // RS256
      ],
      authenticatorSelection: {
        authenticatorAttachment: 'platform',
        // The whole point of FR-2.3: without user verification
        // this is a possession check, not a biometric one.
        userVerification: 'required',
        residentKey: 'preferred',
      },
      timeout: 60_000,
      attestation: 'none',
    },
  });
  return raw as PublicKeyCredential | null;
}

/**
 * Asks the device to confirm its owner is present and signs the
 * server's challenge with the hardware-held key.
 */
export async function startAuthentication(
  challengeB64: string,
  credentialIds: string[]
): Promise<PublicKeyCredential | null> {
  const raw = await navigator.credentials.get({
    publicKey: {
      challenge: fromB64url(challengeB64),
      rpId: window.location.hostname,
      allowCredentials: credentialIds.map((id) => ({
        type: 'public-key' as const,
        id: fromB64url(id),
      })),
      userVerification: 'required',
      timeout: 60_000,
    },
  });
  return raw as PublicKeyCredential | null;
}