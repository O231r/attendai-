'use client';

import { MapContainer, Marker, TileLayer, useMapEvents } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

// Default marker icons break under bundlers — fix URLs.
const DefaultIcon = L.Icon.Default;
delete (DefaultIcon.prototype as { _getIconUrl?: string })
  ._getIconUrl;
(DefaultIcon as unknown as {
  mergeIcons: (icons: Record<string, string>) => void;
}).mergeIcons({
  iconRetinaUrl:
    'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png',
  iconUrl:
    'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png',
  shadowUrl:
    'https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png',
});

function ClickHandler({ onPick }: { onPick: (lat: number, lng: number) => void }) {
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
      <Marker position={center} />
      <ClickHandler onPick={onPick} />
    </MapContainer>
  );
}
