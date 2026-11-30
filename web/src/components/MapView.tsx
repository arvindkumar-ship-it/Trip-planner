import { useEffect, useRef, useState } from 'react';
import maplibregl from 'maplibre-gl';
import type { LatLng } from '../api';

/**
 * The one map of the app: OpenFreeMap's Positron vector tiles drawn by MapLibre, recoloured to
 * the Lake Palace palette (mist land, pale water, white roads, muted labels) so the family's
 * route in ink is the strongest thing on it. In 3D the same map tilts, raises buildings from
 * OpenStreetMap heights and lays the Aravallis under them from Mapterhorn's free terrain.
 *
 * Everything is free and keyless. Attribution for OpenStreetMap, OpenFreeMap and Mapterhorn is
 * shown in the corner, as their licences ask.
 */

export const MAP_STYLE = 'https://tiles.openfreemap.org/styles/positron';
export const TERRAIN_TILEJSON = 'https://tiles.mapterhorn.com/tilejson.json';

export type LineStyle = 'route' | 'drive' | 'walk' | 'split' | 'faint' | 'done';

export interface MapLine {
  id: string;
  /** [lng, lat] pairs. */
  coordinates: Array<[number, number]>;
  style: LineStyle;
}

export type MarkerKind = 'photo' | 'stay' | 'pickup' | 'person' | 'group' | 'label' | 'me';

export interface MapMarker extends LatLng {
  id: string;
  kind: MarkerKind;
  /** Photo pins: the image; people: their initials. */
  photoUrl?: string | null;
  label?: string;
  title: string;
  /** Pixel size of a photo pin or person. */
  size?: number;
  color?: string;
  active?: boolean;
  /** A small number on a photo pin (its order in the day). */
  badge?: string;
  /** People only: an old position, drawn faded. */
  stale?: boolean;
  /** Groups: the travellers standing together here. */
  people?: Array<{ initials: string; color: string; name: string }>;
  onClick?: () => void;
}

export interface MapCamera extends LatLng {
  zoom?: number;
  bearing?: number;
  pitch?: number;
  /** Jump rather than glide: for a replay that moves the camera every frame. */
  instant?: boolean;
}

interface MapViewProps {
  lines: MapLine[];
  markers: MapMarker[];
  /** Points the map frames whenever this list changes (ignored while `follow` is set). */
  frame?: LatLng[];
  /** Keeps the camera on a moving point, as navigation apps do. */
  follow?: MapCamera | null;
  mode?: 'flat' | '3d';
  /** Room kept free around the framed points, for overlays on the map. */
  padding?: { top: number; right: number; bottom: number; left: number };
  label: string;
  className?: string;
  interactive?: boolean;
}

const LINE_PAINT: Record<LineStyle, { color: string; width: number; dash?: number[]; opacity?: number }> = {
  route: { color: '#17223B', width: 4 },
  drive: { color: '#17223B', width: 3, dash: [2, 1.2] },
  walk: { color: '#8A6E3C', width: 3, dash: [0.6, 1.4] },
  split: { color: '#A88A55', width: 3.5 },
  faint: { color: '#9BA1AE', width: 2.5, dash: [1.5, 1.5], opacity: 0.8 },
  done: { color: '#B5B9C3', width: 4 },
};
const LINE_STYLES = Object.keys(LINE_PAINT) as LineStyle[];

/** Positron, recoloured: mist land, quiet water, white roads, labels in muted ink. */
function recolour(map: maplibregl.Map) {
  const style = map.getStyle();
  for (const layer of style.layers ?? []) {
    const id = layer.id.toLowerCase();
    const set = (property: string, value: unknown) => {
      try {
        map.setPaintProperty(layer.id, property, value);
      } catch {
        // A layer without that property: leave it as Positron draws it.
      }
    };
    if (layer.type === 'background') set('background-color', '#F3F4F0');
    else if (layer.type === 'fill' && id.includes('water')) set('fill-color', '#DCE3E5');
    else if (layer.type === 'line' && id.includes('water')) set('line-color', '#CFD8DB');
    else if (layer.type === 'fill' && (id.includes('park') || id.includes('landcover') || id.includes('wood') || id.includes('grass'))) set('fill-color', '#E7EADF');
    else if (layer.type === 'fill' && id.includes('landuse')) set('fill-color', '#EEEEE8');
    else if (layer.type === 'fill' && id.includes('building')) {
      set('fill-color', '#E7E4DA');
      set('fill-outline-color', '#DCD7CA');
    } else if (layer.type === 'line' && (id.includes('road') || id.includes('highway') || id.includes('tunnel') || id.includes('bridge') || id.includes('street'))) {
      set('line-color', id.includes('casing') ? '#E2DED2' : '#FFFFFF');
    } else if (layer.type === 'line' && id.includes('rail')) set('line-color', '#D6D3CA');
    else if (layer.type === 'line' && id.includes('boundary')) set('line-color', '#CDBB92');
    else if (layer.type === 'symbol') {
      set('text-color', id.includes('water') ? '#7D8B96' : '#6C7180');
      set('text-halo-color', '#F3F4F0');
      set('text-halo-width', 1.2);
    }
  }
}

/** The vector source and layer of OpenStreetMap buildings in the loaded style (OpenMapTiles schema). */
function buildingSource(map: maplibregl.Map): { source: string; layer: string } | null {
  for (const layer of map.getStyle().layers ?? []) {
    const sourceLayer = (layer as { 'source-layer'?: string })['source-layer'];
    const source = (layer as { source?: string }).source;
    if (sourceLayer === 'building' && typeof source === 'string') return { source, layer: sourceLayer };
  }
  return map.getSource('openmaptiles') ? { source: 'openmaptiles', layer: 'building' } : null;
}

function ensureOverlayLayers(map: maplibregl.Map) {
  if (!map.getSource('rg-lines')) map.addSource('rg-lines', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
  if (!map.getLayer('rg-casing')) {
    map.addLayer({
      id: 'rg-casing',
      type: 'line',
      source: 'rg-lines',
      filter: ['in', ['get', 'style'], ['literal', ['route', 'split', 'done']]],
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': '#FFFFFF', 'line-width': 8, 'line-opacity': 0.9 },
    });
  }
  for (const style of LINE_STYLES) {
    const id = `rg-line-${style}`;
    if (map.getLayer(id)) continue;
    const paint = LINE_PAINT[style];
    map.addLayer({
      id,
      type: 'line',
      source: 'rg-lines',
      filter: ['==', ['get', 'style'], style],
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': paint.color,
        'line-width': paint.width,
        'line-opacity': paint.opacity ?? 1,
        ...(paint.dash ? { 'line-dasharray': paint.dash } : {}),
      },
    });
  }
}

function set3d(map: maplibregl.Map, on: boolean) {
  const buildings = buildingSource(map);
  if (on) {
    if (!map.getSource('rg-terrain')) {
      map.addSource('rg-terrain', { type: 'raster-dem', url: TERRAIN_TILEJSON, tileSize: 512, encoding: 'terrarium' });
    }
    if (!map.getLayer('rg-hillshade')) {
      const firstSymbol = (map.getStyle().layers ?? []).find((layer) => layer.type === 'symbol')?.id;
      map.addLayer(
        { id: 'rg-hillshade', type: 'hillshade', source: 'rg-terrain', paint: { 'hillshade-shadow-color': '#9AA0AC', 'hillshade-highlight-color': '#FFFFFF', 'hillshade-accent-color': '#C9C3B4', 'hillshade-exaggeration': 0.35 } },
        firstSymbol,
      );
    }
    try {
      map.setTerrain({ source: 'rg-terrain', exaggeration: 1.5 });
    } catch {
      // Terrain tiles unreachable: the map stays tilted without relief.
    }
    if (buildings && !map.getLayer('rg-buildings-3d')) {
      map.addLayer(
        {
          id: 'rg-buildings-3d',
          type: 'fill-extrusion',
          source: buildings.source,
          'source-layer': buildings.layer,
          minzoom: 13,
          paint: {
            'fill-extrusion-color': ['interpolate', ['linear'], ['coalesce', ['get', 'render_height'], 6], 0, '#ECE9E0', 30, '#DCD7CA'],
            'fill-extrusion-height': ['coalesce', ['get', 'render_height'], 6],
            'fill-extrusion-base': ['coalesce', ['get', 'render_min_height'], 0],
            'fill-extrusion-opacity': 0.9,
          },
        },
        'rg-casing',
      );
    }
    if (map.getLayer('rg-buildings-3d')) map.setLayoutProperty('rg-buildings-3d', 'visibility', 'visible');
    if (map.getLayer('rg-hillshade')) map.setLayoutProperty('rg-hillshade', 'visibility', 'visible');
  } else {
    try {
      map.setTerrain(null);
    } catch {
      // No terrain was set.
    }
    if (map.getLayer('rg-buildings-3d')) map.setLayoutProperty('rg-buildings-3d', 'visibility', 'none');
    if (map.getLayer('rg-hillshade')) map.setLayoutProperty('rg-hillshade', 'visibility', 'none');
  }
}

function markerElement(marker: MapMarker): HTMLElement {
  const element = document.createElement('button');
  element.type = 'button';
  element.className = `rgm rgm--${marker.kind}${marker.active ? ' is-active' : ''}${marker.stale ? ' is-stale' : ''}`;
  element.title = marker.title;
  element.setAttribute('aria-label', marker.title);
  const size = marker.size ?? (marker.kind === 'photo' ? 40 : marker.kind === 'person' || marker.kind === 'me' ? 30 : 14);
  element.style.setProperty('--size', `${size}px`);
  if (marker.color) element.style.setProperty('--tint', marker.color);
  if (marker.kind === 'photo') {
    if (marker.photoUrl) {
      const image = document.createElement('img');
      image.src = marker.photoUrl;
      image.alt = '';
      image.loading = 'lazy';
      element.appendChild(image);
    } else {
      element.classList.add('rgm--nophoto');
      element.textContent = marker.label ?? '';
    }
    if (marker.badge) {
      const badge = document.createElement('span');
      badge.className = 'rgm__badge';
      badge.textContent = marker.badge;
      element.appendChild(badge);
    }
  } else if (marker.kind === 'person' || marker.kind === 'me') {
    element.textContent = marker.label ?? '';
  } else if (marker.kind === 'group') {
    for (const person of marker.people ?? []) {
      const face = document.createElement('span');
      face.className = 'rgm__face';
      face.style.setProperty('--tint', person.color);
      face.textContent = person.initials;
      face.title = person.name;
      element.appendChild(face);
    }
  } else if (marker.kind === 'label') {
    element.textContent = marker.label ?? marker.title;
  }
  if (!marker.onClick) element.tabIndex = -1;
  return element;
}

const signature = (marker: MapMarker) =>
  [marker.kind, marker.photoUrl ?? '', marker.label ?? '', marker.size ?? '', marker.color ?? '', marker.active ? 1 : 0, marker.badge ?? '', marker.stale ? 1 : 0, marker.title, (marker.people ?? []).map((person) => person.initials).join('')].join('|');

export function MapView({ lines, markers, frame, follow, mode = 'flat', padding = { top: 60, right: 60, bottom: 60, left: 60 }, label, className = '', interactive = true }: MapViewProps) {
  const container = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const markerRefs = useRef(new Map<string, { marker: maplibregl.Marker; sig: string; onClick?: () => void }>());
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);

  // Create the map once.
  useEffect(() => {
    if (!container.current) return;
    let map: maplibregl.Map;
    try {
      map = new maplibregl.Map({
        container: container.current,
        style: MAP_STYLE,
        center: [75.8, 26.9],
        zoom: 6,
        attributionControl: { compact: true, customAttribution: 'Terrain: Mapterhorn' },
        interactive,
        maxPitch: 75,
        cooperativeGestures: false,
      });
    } catch (error) {
      setFailed((error as Error).message || 'This browser cannot draw maps (WebGL is off).');
      return;
    }
    mapRef.current = map;
    try {
      if (interactive) map.addControl(new maplibregl.NavigationControl({ showCompass: true, visualizePitch: true }), 'top-right');
    } catch {
      // The map still works without its zoom buttons.
    }
    // The credits line starts folded to its (i) button so it never covers the map; a tap opens it.
    map.on('load', () => {
      for (const element of container.current?.querySelectorAll('.maplibregl-ctrl-attrib') ?? []) {
        element.classList.remove('maplibregl-compact-show');
        element.removeAttribute('open');
      }
    });
    map.on('style.load', () => {
      recolour(map);
      ensureOverlayLayers(map);
      setReady(true);
    });
    map.on('error', (event: { error?: Error }) => {
      // Tile hiccups are retried by MapLibre; only a style that cannot load is fatal.
      if (!map.isStyleLoaded() && event.error && /style/i.test(event.error.message)) setFailed('The map could not load. Check your connection and reload.');
    });
    const resize = new ResizeObserver(() => map.resize());
    resize.observe(container.current);
    return () => {
      resize.disconnect();
      for (const entry of markerRefs.current.values()) entry.marker.remove();
      markerRefs.current.clear();
      map.remove();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Lines.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    const source = map.getSource('rg-lines') as maplibregl.GeoJSONSource | undefined;
    source?.setData({
      type: 'FeatureCollection',
      features: lines
        .filter((line) => line.coordinates.length >= 2)
        .map((line) => ({ type: 'Feature' as const, properties: { id: line.id, style: line.style }, geometry: { type: 'LineString' as const, coordinates: line.coordinates } })),
    });
  }, [lines, ready]);

  // Markers, kept by id so moving people glide rather than flicker.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    const seen = new Set<string>();
    for (const marker of markers) {
      seen.add(marker.id);
      const sig = signature(marker);
      const existing = markerRefs.current.get(marker.id);
      if (existing && existing.sig === sig) {
        existing.marker.setLngLat([marker.lng, marker.lat]);
        existing.onClick = marker.onClick;
        continue;
      }
      existing?.marker.remove();
      const element = markerElement(marker);
      // The latest handler is looked up on click, so a re-render never leaves a stale one.
      element.addEventListener('click', (event) => {
        event.stopPropagation();
        markerRefs.current.get(marker.id)?.onClick?.();
      });
      const anchor = marker.kind === 'label' ? 'left' : 'center';
      const created = new maplibregl.Marker({ element, anchor, offset: marker.kind === 'label' ? [10, 0] : [0, 0] }).setLngLat([marker.lng, marker.lat]).addTo(map);
      markerRefs.current.set(marker.id, { marker: created, sig, onClick: marker.onClick });
    }
    for (const [id, entry] of markerRefs.current) {
      if (!seen.has(id)) {
        entry.marker.remove();
        markerRefs.current.delete(id);
      }
    }
  }, [markers, ready]);

  // 2D or 3D.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    set3d(map, mode === '3d');
    if (!follow) map.easeTo({ pitch: mode === '3d' ? 58 : 0, bearing: mode === '3d' ? -18 : 0, duration: 900 });
  }, [mode, ready, follow]);

  // Frame the points.
  const frameKey = (frame ?? []).map((point) => `${point.lat.toFixed(4)},${point.lng.toFixed(4)}`).join(';');
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready || follow || !frame || frame.length === 0) return;
    if (frame.length === 1) {
      map.easeTo({ center: [frame[0]!.lng, frame[0]!.lat], zoom: 14, duration: 700 });
      return;
    }
    const bounds = new maplibregl.LngLatBounds([frame[0]!.lng, frame[0]!.lat], [frame[0]!.lng, frame[0]!.lat]);
    for (const point of frame) bounds.extend([point.lng, point.lat]);
    map.fitBounds(bounds, { padding, maxZoom: mode === '3d' ? 15.5 : 15, duration: 800, pitch: mode === '3d' ? 58 : 0, bearing: mode === '3d' ? -18 : 0 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [frameKey, ready, follow === null || follow === undefined]);

  // Follow a moving point.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready || !follow) return;
    const camera = { center: [follow.lng, follow.lat] as [number, number], zoom: follow.zoom ?? 16, bearing: follow.bearing ?? map.getBearing(), pitch: follow.pitch ?? (mode === '3d' ? 60 : 0) };
    if (follow.instant) {
      // Ease the bearing a little each frame so turns do not snap.
      const bearing = map.getBearing();
      const delta = ((((camera.bearing - bearing) % 360) + 540) % 360) - 180;
      map.jumpTo({ ...camera, bearing: bearing + delta * 0.08, zoom: map.getZoom() + (camera.zoom - map.getZoom()) * 0.05 });
    } else map.easeTo({ ...camera, duration: 1000 });
  }, [follow?.lat, follow?.lng, follow?.bearing, follow?.zoom, ready, mode]);

  return (
    <div className={`mapview ${className}`} role="region" aria-label={label}>
      <div ref={container} className="mapview__canvas" />
      {failed ? <div className="mapview__failed">{failed}</div> : null}
    </div>
  );
}
