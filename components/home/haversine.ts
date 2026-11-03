/**
 * Haversine distance (client-side display copy of the
 * server-side SQL function — the server always
 * re-validates, FR-2.4).
 *
 * No 'use client' directive: this is a pure function, and the F2 risk
 * rules import it from a server action, where a client reference would
 * have no body.
 */
export function haversineMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const R = 6371000;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}
