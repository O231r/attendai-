'use client';

import dynamic from 'next/dynamic';

/**
 * Map picker (FR-1.3 step 2, FR-5.13).
 * react-leaflet requires a real DOM, so the map is
 * loaded client-only. OpenStreetMap needs no API key.
 */
const MapInner = dynamic(() => import('./MapInner'), {
  ssr: false,
  loading: () => (
    <div className="h-80 w-full animate-pulse rounded-3xl bg-slate-100" />
  ),
});

export function MapPicker({
  center,
  onPick,
}: {
  center: [number, number];
  onPick: (lat: number, lng: number) => void;
}) {
  return <MapInner center={center} onPick={onPick} />;
}
