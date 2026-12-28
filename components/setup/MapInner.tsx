'use client';

import { useEffect } from 'react';
import { MapContainer, Marker, TileLayer, useMap, useMapEvents } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

/**
 * Branch map picker (FR-1.3 step 2, FR-5.13).
 *
 * The pin is a CSS divIcon rather than Leaflet's default image:
 * the default asset path breaks under bundlers, and a CDN URL
 * would make the wizard fail offline.
 */
const branchPin = L.divIcon({
  className: '',
  html:
    '<span style="display:block;width:26px;height:26px;border-radius:9999px;' +
    'background:#0b5c69;border:3px solid #ffffff;' +
    'box-shadow:0 2px 6px rgba(21,24,27,0.3)"></span>',
  iconSize: [26, 26],
  iconAnchor: [13, 13],
  popupAnchor: [0, -13],
});

/**
 * `MapContainer`'s `center` prop is mount-only, so a position
 * arriving from "use my location" (or typed into the lat/lng
 * fields) moved the pin but left the viewport where it was.
 * Re-center on the values, not the array identity: parents pass
 * a fresh `[lat, lng]` tuple every render.
 */
function Recenter({ center }: { center: [number, number] }) {
  const map = useMap();
  const [lat, lng] = center;
  useEffect(() => {
    map.setView([lat, lng]);
  }, [map, lat, lng]);
  return null;
}

function ClickHandler({
  onPick,
}: {
  onPick: (lat: number, lng: number) => void;
}) {
  useMapEvents({
    click(e) {
      onPick(e.latlng.lat, e.latlng.lng);
    },
  });
  return null;
}

export default function MapInner({
  center,
  onPick,
}: {
  center: [number, number];
  onPick: (lat: number, lng: number) => void;
}) {
  return (
    <MapContainer
      center={center}
      zoom={13}
      style={{ height: 320, width: '100%' }}
      scrollWheelZoom={false}
      attributionControl
    >
      <TileLayer
        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
      />
      {/* Picking happens on the map click; the pin itself is a
          decorative indicator. Leaflet gives keyboard-marker
          role="button" (interactive and keyboard are separate
          options), which axe flags as a nameless button. */}
      <Marker position={center} icon={branchPin} interactive={false} keyboard={false} />
      <ClickHandler onPick={onPick} />
      <Recenter center={center} />
    </MapContainer>
  );
}