/**
 * One-shot browser position, shared by the branch forms
 * (settings + setup wizard). Check-in keeps its own inline
 * version because it also derives the geofence verdict.
 *
 * Rejects with a stable code the caller can translate:
 * - `location_unavailable` — no geolocation on this device/browser
 * - `location_denied`      — the user refused the permission
 * - `location_error`       — timeout or any other failure
 */

export interface MyPosition {
  lat: number;
  lng: number;
  accuracy: number;
}

export function getMyPosition(): Promise<MyPosition> {
  return new Promise((resolve, reject) => {
    if (
      typeof navigator === 'undefined' ||
      !navigator.geolocation
    ) {
      reject(new Error('location_unavailable'));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) =>
        resolve({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracy: pos.coords.accuracy,
        }),
      (err) =>
        reject(
          new Error(
            err.code === err.PERMISSION_DENIED
              ? 'location_denied'
              : 'location_error'
          )
        ),
      { enableHighAccuracy: true, maximumAge: 30_000, timeout: 15_000 }
    );
  });
}
