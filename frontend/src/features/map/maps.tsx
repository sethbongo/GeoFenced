import 'leaflet/dist/leaflet.css';
import '@geoman-io/leaflet-geoman-free/dist/leaflet-geoman.css';
import './leaflet-global';
import '@geoman-io/leaflet-geoman-free';
import L from 'leaflet';
import { useEffect, useRef } from 'react';
import { Circle, CircleMarker, GeoJSON, MapContainer, TileLayer, useMap } from 'react-leaflet';
import type { GeoJsonPolygon } from '../../types/api';

export const OSM_TILES = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
export const OSM_ATTRIBUTION = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';
export const PH_CENTER: [number, number] = [12.8797, 121.774];

export const BOUNDARY_STYLE: L.PathOptions = { color: '#1F5FBF', weight: 3, dashArray: '8 6', fillColor: '#1F5FBF', fillOpacity: 0.12 };

/** Converts a GeoJSON polygon ([lng, lat]) to Leaflet positions ([lat, lng]). */
export function polygonToLatLngs(p: GeoJsonPolygon): [number, number][] {
  return p.coordinates[0].map(([lng, lat]) => [lat, lng]);
}

function FitTo({ polygon, point }: { polygon?: GeoJsonPolygon | null; point?: [number, number] | null }) {
  const map = useMap();
  useEffect(() => {
    const pts: [number, number][] = [...(polygon ? polygonToLatLngs(polygon) : []), ...(point ? [point] : [])];
    if (pts.length) map.fitBounds(L.latLngBounds(pts).pad(0.25), { maxZoom: 19 });
  }, [map, polygon, point]);
  return null;
}

/** Read-only map that shows a venue boundary and, optionally, a check-in point with its accuracy radius. */
export function BoundaryMap({ polygon, point, accuracy, inside, height = 280, label }: { polygon?: GeoJsonPolygon | null; point?: [number, number] | null; accuracy?: number | null; inside?: boolean; height?: number; label: string }) {
  return (
    <div role="img" aria-label={label} style={{ height }} className="overflow-hidden rounded-[var(--radius-panel)] border border-rule">
      <MapContainer center={PH_CENTER} zoom={6} style={{ height: '100%' }} scrollWheelZoom={false}>
        <TileLayer url={OSM_TILES} attribution={OSM_ATTRIBUTION} maxZoom={19} />
        {polygon && <GeoJSON key={JSON.stringify(polygon)} data={polygon} style={BOUNDARY_STYLE} />}
        {point && accuracy ? <Circle center={point} radius={accuracy} pathOptions={{ color: inside ? '#1E7A4C' : '#B42318', weight: 1, fillOpacity: 0.12 }} /> : null}
        {point && <CircleMarker center={point} radius={7} pathOptions={{ color: '#fff', weight: 2, fillColor: inside ? '#1E7A4C' : '#B42318', fillOpacity: 1 }} />}
        <FitTo polygon={polygon} point={point} />
      </MapContainer>
    </div>
  );
}

interface EditorProps {
  value: GeoJsonPolygon | null;
  onChange: (polygon: GeoJsonPolygon | null) => void;
  flyTo: { lat: number; lng: number; zoom?: number } | null;
}

/** Leaflet-Geoman controls: draw one polygon, drag vertices to edit, remove it. Emits GeoJSON ([lng, lat]). */
function GeomanControls({ value, onChange, flyTo }: EditorProps) {
  const map = useMap();
  const layerRef = useRef<L.Polygon | null>(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  const emit = (layer: L.Polygon | null) => {
    if (!layer) return onChangeRef.current(null);
    const gj = layer.toGeoJSON(14).geometry as GeoJsonPolygon;
    onChangeRef.current({ type: 'Polygon', coordinates: [gj.coordinates[0]] });
  };

  useEffect(() => {
    map.pm.addControls({
      position: 'topleft',
      drawMarker: false,
      drawCircleMarker: false,
      drawPolyline: false,
      drawRectangle: true,
      drawCircle: false,
      drawText: false,
      cutPolygon: false,
      rotateMode: false,
      dragMode: true,
      editMode: true,
      removalMode: true,
    });
    map.pm.setGlobalOptions({ pathOptions: BOUNDARY_STYLE, snappable: true, allowSelfIntersection: false });
    map.pm.setLang('en');

    const attach = (layer: L.Polygon) => {
      layer.on('pm:edit pm:dragend', () => emit(layer));
      layer.on('pm:remove', () => {
        layerRef.current = null;
        emit(null);
      });
    };

    const onCreate = (e: { layer: L.Layer }) => {
      if (layerRef.current) map.removeLayer(layerRef.current);
      layerRef.current = e.layer as L.Polygon;
      attach(layerRef.current);
      emit(layerRef.current);
    };
    map.on('pm:create', onCreate as L.LeafletEventHandlerFn);

    if (value && !layerRef.current) {
      const layer = L.polygon(polygonToLatLngs(value), BOUNDARY_STYLE).addTo(map);
      layerRef.current = layer;
      attach(layer);
      map.fitBounds(layer.getBounds().pad(0.3), { maxZoom: 19 });
    }
    return () => {
      map.off('pm:create', onCreate as L.LeafletEventHandlerFn);
      map.pm.removeControls();
    };
    // value is only used for the initial boundary; later changes come from the map itself.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map]);

  // External "clear" (value set to null from outside).
  useEffect(() => {
    if (value === null && layerRef.current) {
      map.removeLayer(layerRef.current);
      layerRef.current = null;
    }
  }, [value, map]);

  useEffect(() => {
    if (flyTo) map.flyTo([flyTo.lat, flyTo.lng], flyTo.zoom ?? 18, { duration: 0.8 });
  }, [flyTo, map]);

  return null;
}

export function GeofenceEditor(props: EditorProps) {
  return (
    <div className="h-[520px] overflow-hidden rounded-[var(--radius-panel)] border border-rule" aria-label="Venue boundary editor map">
      <MapContainer center={PH_CENTER} zoom={6} style={{ height: '100%' }} doubleClickZoom={false}>
        <TileLayer url={OSM_TILES} attribution={OSM_ATTRIBUTION} maxZoom={19} />
        <GeomanControls {...props} />
      </MapContainer>
    </div>
  );
}
