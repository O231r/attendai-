'use client';

import { MapContainer, Marker, TileLayer, useMapEvents } from 'react-leaflet';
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
    'background:#4f46e5;border:3px solid #ffffff;' +
    'box-shadow:0 4px 10px rgba(15,23,42,0.35)"></span>',
  iconSize: [26, 26],
  iconAnchor: [13, 13],
  popupAnchor: [0, -13],
});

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
    </MapContainer>
  );
}