import { useEffect } from 'react';
import { MapContainer, Marker, TileLayer, useMap, useMapEvents } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { BD_BOUNDS } from '@pp/shared';

// Cumilla city centre: the first area served.
const DEFAULT_CENTER = [23.4607, 91.1809];

// A CSS pin instead of Leaflet's default image icon (its image paths break in bundled apps).
const pin = L.divIcon({
  className: '',
  html: '<div style="width:26px;height:26px;border-radius:50% 50% 50% 0;background:oklch(0.55 0.12 175);border:3px solid white;transform:rotate(-45deg);box-shadow:0 2px 6px rgba(0,0,0,.35)"></div>',
  iconSize: [26, 26],
  iconAnchor: [13, 26],
});

const inBangladesh = ({ lat, lng }) =>
  lat >= BD_BOUNDS.minLat &&
  lat <= BD_BOUNDS.maxLat &&
  lng >= BD_BOUNDS.minLng &&
  lng <= BD_BOUNDS.maxLng;

function ClickToPlace({ onChange }) {
  useMapEvents({
    click(e) {
      if (inBangladesh(e.latlng)) onChange({ lat: round(e.latlng.lat), lng: round(e.latlng.lng) });
    },
  });
  return null;
}

/** Re-centres when the value is set from outside (e.g. loading a saved pin). */
function FollowValue({ value }) {
  const map = useMap();
  useEffect(() => {
    if (value) map.setView([value.lat, value.lng], Math.max(map.getZoom(), 16));
  }, [map, value?.lat, value?.lng]); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}

const round = (n) => Math.round(n * 1e6) / 1e6;

/**
 * OpenStreetMap with one pin. Tap the map or drag the pin. readOnly shows the pin only.
 * Tiles come from tile.openstreetmap.org, which is fine for development and light use; a production
 * launch should use a tile provider (decision 19).
 */
export function MapPicker({ value, onChange, readOnly = false, className = 'h-72 sm:h-80' }) {
  return (
    <div className={`overflow-hidden rounded-lg border ${className}`}>
      <MapContainer
        center={value ? [value.lat, value.lng] : DEFAULT_CENTER}
        zoom={value ? 16 : 13}
        maxBounds={[
          [BD_BOUNDS.minLat, BD_BOUNDS.minLng],
          [BD_BOUNDS.maxLat, BD_BOUNDS.maxLng],
        ]}
        minZoom={7}
        scrollWheelZoom={false}
        className="size-full"
      >
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
        />
        {!readOnly && <ClickToPlace onChange={onChange} />}
        <FollowValue value={value} />
        {value && (
          <Marker
            position={[value.lat, value.lng]}
            icon={pin}
            draggable={!readOnly}
            eventHandlers={{
              dragend: (e) => {
                const p = e.target.getLatLng();
                if (inBangladesh(p)) onChange({ lat: round(p.lat), lng: round(p.lng) });
              },
            }}
          />
        )}
      </MapContainer>
    </div>
  );
}
