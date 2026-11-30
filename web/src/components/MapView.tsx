import { useEffect, useRef, useState } from 'react';
import maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import type { LatLng } from '../api';

/**
 * The one map of the app: OpenFreeMap's Positron vector tiles drawn by MapLibre, recoloured to
 * the Lake Palace palette (mist land, pale water, white roads, muted labels) so the family's
 * route is the strongest thing on it.
 *
 * A route reads as a path, not as lines: every leg carries arrows in the direction of travel,
 * legs are numbered and coloured in order (brass at the start of the day, deepening to ink),
 * and the drive back to the hotel is dashed and quieter.
 *
 * In 3D the map tilts under a sky, lays the Aravallis under it from Mapterhorn's free terrain,
 * raises every OpenStreetMap building, and stands each stop up as a brass star pillar (taller
 * for famous places) with the family as coloured columns that move along the roads.
 *
 * Everything is free and keyless. Attribution for OpenStreetMap, OpenFreeMap and Mapterhorn
 * sits folded in the corner, as their licences ask.
 */

export const MAP_STYLE = 'https://tiles.openfreemap.org/styles/positron';
export const TERRAIN_TILEJSON = 'https://tiles.mapterhorn.com/tilejson.json';

export type LineStyle = 'route' | 'drive' | 'walk' | 'split' | 'return' | 'faint' | 'done';

export interface MapLine {
  id: string;
  /** [lng, lat] pairs. */
  coordinates: Array<[number, number]>;
  style: LineStyle;
  /** Overrides the style's colour: legs of a day are coloured in order. */
  color?: string;
  /** Draws arrows in the direction of travel (on by default for route, drive, split and return). */
  arrows?: boolean;
  /** A dimmed leg, when another one is in focus. */
  faded?: boolean;
}

export type MarkerKind = 'photo' | 'stay' | 'pickup' | 'person' | 'group' | 'label' | 'leg' | 'me';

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

/** Shapes standing up from the ground in 3D: a brass star pillar for a stop, a column for a person. */
export interface MapSolid extends LatLng {
  id: string;
  shape: 'star' | 'disc';
  radiusM: number;
  heightM: number;
  color: string;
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
  solids?: MapSolid[];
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

const LINE_PAINT: Record<LineStyle, { color: string; width: number; dash?: number[]; opacity?: number; arrows: boolean }> = {
  route: { color: '#17223B', width: 5, arrows: true },
  drive: { color: '#17223B', width: 4, dash: [2, 1.2], arrows: true },
  walk: { color: '#8A6E3C', width: 3, dash: [0.6, 1.4], arrows: false },
  split: { color: '#A88A55', width: 4, arrows: true },
  return: { color: '#7D8496', width: 3.5, dash: [1.6, 1.2], opacity: 0.85, arrows: true },
  faint: { color: '#9BA1AE', width: 2.5, dash: [1.5, 1.5], opacity: 0.8, arrows: false },
  done: { color: '#B5B9C3', width: 5, arrows: false },
};
const LINE_STYLES = Object.keys(LINE_PAINT) as LineStyle[];

/** The colours of a day's legs in order: brass in the morning, deepening to ink by evening. */
const LEG_RAMP = ['#B08D4F', '#9A7B45', '#7C6A4A', '#5E5A52', '#424A5A', '#2C3650', '#17223B'];
export function legColour(index: number, count: number): string {
  if (count <= 1) return '#17223B';
  return LEG_RAMP[Math.round((index / (count - 1)) * (LEG_RAMP.length - 1))]!;
}

/** Positron, recoloured: mist land, quiet water, white roads, labels in muted ink. */
function recolour(map: maplibregl.Map) {
  for (const layer of map.getStyle().layers ?? []) {
    const id = layer.id.toLowerCase();
    const set = (property: string, value: unknown) => {
      try {
        map.setPaintProperty(layer.id, property, value);
      } catch {
        // A layer without that property: leave it as Positron draws it.
      }
    };
    if (layer.type === 'background') set('background-color', '#F3F4F0');
    else if (layer.type === 'fill' && id.includes('water')) set('fill-color', '#D6E0E4');
    else if (layer.type === 'line' && id.includes('water')) set('line-color', '#C9D5DA');
    else if (layer.type === 'fill' && (id.includes('park') || id.includes('landcover') || id.includes('wood') || id.includes('grass'))) set('fill-color', '#E5E9DD');
    else if (layer.type === 'fill' && id.includes('landuse')) set('fill-color', '#EEEEE8');
    else if (layer.type === 'fill' && id.includes('building')) {
      set('fill-color', '#E7E4DA');
      set('fill-outline-color', '#DCD7CA');
    } else if (layer.type === 'line' && (id.includes('road') || id.includes('highway') || id.includes('tunnel') || id.includes('bridge') || id.includes('street'))) {
      set('line-color', id.includes('casing') ? '#E2DED2' : '#FFFFFF');
    } else if (layer.type === 'line' && id.includes('rail')) set('line-color', '#D6D3CA');
    else if (layer.type === 'line' && id.includes('boundary')) set('line-color', '#CDBB92');
    else if (layer.type === 'symbol') {
      set('text-color', id.includes('water') ? '#6F7E89' : '#5F6473');
      set('text-halo-color', '#F3F4F0');
      set('text-halo-width', 1.2);
    }
  }
}

/** A small chevron, drawn once, that the arrow layer repeats along each leg. */
function addArrowImage(map: maplibregl.Map) {
  if (map.hasImage('rg-arrow')) return;
  const size = 24;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const context = canvas.getContext('2d');
  if (!context) return;
  context.lineCap = 'round';
  context.lineJoin = 'round';
  // White halo, then the chevron, pointing right (MapLibre turns it along the line).
  for (const [width, colour] of [[7, '#FFFFFF'], [3.2, '#17223B']] as const) {
    context.strokeStyle = colour;
    context.lineWidth = width;
    context.beginPath();
    context.moveTo(8, 6);
    context.lineTo(15, 12);
    context.lineTo(8, 18);
    context.stroke();
  }
  map.addImage('rg-arrow', context.getImageData(0, 0, size, size), { pixelRatio: 2, sdf: false });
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

const EMPTY = { type: 'FeatureCollection', features: [] };

function ensureOverlayLayers(map: maplibregl.Map) {
  addArrowImage(map);
  if (!map.getSource('rg-lines')) map.addSource('rg-lines', { type: 'geojson', data: EMPTY });
  if (!map.getSource('rg-solids')) map.addSource('rg-solids', { type: 'geojson', data: EMPTY });
  if (!map.getLayer('rg-casing')) {
    map.addLayer({
      id: 'rg-casing',
      type: 'line',
      source: 'rg-lines',
      filter: ['in', ['get', 'style'], ['literal', ['route', 'split', 'done', 'drive', 'return']]],
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': '#FFFFFF', 'line-width': ['+', ['get', 'width'], 4], 'line-opacity': ['case', ['get', 'faded'], 0.3, 0.95] },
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
        'line-color': ['coalesce', ['get', 'color'], paint.color],
        'line-width': paint.width,
        'line-opacity': ['case', ['get', 'faded'], 0.22, paint.opacity ?? 1],
        ...(paint.dash ? { 'line-dasharray': paint.dash } : {}),
      },
    });
  }
  if (!map.getLayer('rg-arrows')) {
    map.addLayer({
      id: 'rg-arrows',
      type: 'symbol',
      source: 'rg-lines',
      filter: ['all', ['==', ['get', 'arrows'], true], ['!', ['get', 'faded']]],
      layout: {
        'symbol-placement': 'line',
        'symbol-spacing': 70,
        'icon-image': 'rg-arrow',
        'icon-size': 1,
        'icon-allow-overlap': true,
        'icon-ignore-placement': true,
        'icon-rotation-alignment': 'map',
        'icon-pitch-alignment': 'map',
      },
    });
  }
  if (!map.getLayer('rg-solids')) {
    map.addLayer({
      id: 'rg-solids',
      type: 'fill-extrusion',
      source: 'rg-solids',
      paint: {
        'fill-extrusion-color': ['get', 'color'],
        'fill-extrusion-height': ['get', 'height'],
        'fill-extrusion-base': 0,
        'fill-extrusion-opacity': 0.92,
      },
      layout: { visibility: 'none' },
    });
  }
}

function set3d(map: maplibregl.Map, on: boolean) {
  const buildings = buildingSource(map);
  const setVisible = (id: string, visible: boolean) => map.getLayer(id) && map.setLayoutProperty(id, 'visibility', visible ? 'visible' : 'none');
  if (on) {
    if (!map.getSource('rg-terrain')) map.addSource('rg-terrain', { type: 'raster-dem', url: TERRAIN_TILEJSON, tileSize: 512, encoding: 'terrarium' });
    if (!map.getLayer('rg-hillshade')) {
      const firstSymbol = (map.getStyle().layers ?? []).find((layer) => layer.type === 'symbol')?.id;
      map.addLayer(
        { id: 'rg-hillshade', type: 'hillshade', source: 'rg-terrain', paint: { 'hillshade-shadow-color': '#8E95A3', 'hillshade-highlight-color': '#FFFFFF', 'hillshade-accent-color': '#C2BBA9', 'hillshade-exaggeration': 0.5 } },
        firstSymbol,
      );
    }
    try {
      map.setTerrain({ source: 'rg-terrain', exaggeration: 1.7 });
    } catch {
      // Terrain tiles unreachable: the map stays tilted without relief.
    }
    try {
      // A pale Rajasthan sky and haze on the horizon, so the tilted map reads as a landscape.
      map.setSky({ 'sky-color': '#C7D4E2', 'horizon-color': '#EEF0EC', 'fog-color': '#F3F4F0', 'sky-horizon-blend': 0.55, 'horizon-fog-blend': 0.7, 'fog-ground-blend': 0.35, 'atmosphere-blend': 0 });
      map.setLight({ anchor: 'map', position: [1.4, 210, 35], color: '#FFFFFF', intensity: 0.38 });
    } catch {
      // Older renderers: no sky.
    }
    if (buildings && !map.getLayer('rg-buildings-3d')) {
      map.addLayer(
        {
          id: 'rg-buildings-3d',
          type: 'fill-extrusion',
          source: buildings.source,
          'source-layer': buildings.layer,
          minzoom: 12.5,
          paint: {
            'fill-extrusion-color': ['interpolate', ['linear'], ['coalesce', ['get', 'render_height'], 6], 0, '#EFECE3', 12, '#E4DFD2', 40, '#D2CBBA'],
            'fill-extrusion-height': ['interpolate', ['linear'], ['zoom'], 12.5, 0, 14, ['*', ['coalesce', ['get', 'render_height'], 6], 1.15]],
            'fill-extrusion-base': ['coalesce', ['get', 'render_min_height'], 0],
            'fill-extrusion-opacity': 0.95,
            'fill-extrusion-vertical-gradient': true,
          },
        },
        'rg-casing',
      );
    }
    setVisible('rg-buildings-3d', true);
    setVisible('rg-hillshade', true);
    setVisible('rg-solids', true);
  } else {
    try {
      map.setTerrain(null);
    } catch {
      // No terrain was set.
    }
    setVisible('rg-buildings-3d', false);
    setVisible('rg-hillshade', false);
    setVisible('rg-solids', false);
  }
}

/** A footprint polygon in [lng, lat]: an eight-point star (the look's ornament) or a disc. */
function footprint(solid: MapSolid): Array<[number, number]> {
  const points = solid.shape === 'star' ? 16 : 20;
  const metresPerDegreeLat = 111_320;
  const metresPerDegreeLng = 111_320 * Math.cos((solid.lat * Math.PI) / 180);
  const ring: Array<[number, number]> = [];
  for (let index = 0; index <= points; index++) {
    const angle = (index / points) * Math.PI * 2;
    const radius = solid.shape === 'star' && index % 2 === 1 ? solid.radiusM * 0.45 : solid.radiusM;
    ring.push([solid.lng + (Math.cos(angle) * radius) / metresPerDegreeLng, solid.lat + (Math.sin(angle) * radius) / metresPerDegreeLat]);
  }
  return ring;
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
  } else if (marker.kind === 'label' || marker.kind === 'leg') {
    element.textContent = marker.label ?? marker.title;
  }
  if (!marker.onClick) element.tabIndex = -1;
  return element;
}

const signature = (marker: MapMarker) =>
  [marker.kind, marker.photoUrl ?? '', marker.label ?? '', marker.size ?? '', marker.color ?? '', marker.active ? 1 : 0, marker.badge ?? '', marker.stale ? 1 : 0, marker.title, (marker.people ?? []).map((person) => person.initials).join('')].join('|');

export function MapView({ lines, markers, solids = [], frame, follow, mode = 'flat', padding = { top: 60, right: 60, bottom: 60, left: 60 }, label, className = '', interactive = true }: MapViewProps) {
  const container = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const markerRefs = useRef(new Map<string, { marker: maplibregl.Marker; sig: string; onClick?: () => void }>());
  const [visible, setVisible] = useState(false);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);

  // A map costs memory and a GPU context: it is made only when it scrolls into view.
  useEffect(() => {
    const element = container.current;
    if (!element || visible) return;
    if (typeof IntersectionObserver === 'undefined') {
      setVisible(true);
      return;
    }
    const observer = new IntersectionObserver((entries) => entries.some((entry) => entry.isIntersecting) && setVisible(true), { rootMargin: '200px' });
    observer.observe(element);
    return () => observer.disconnect();
  }, [visible]);

  // Create the map once it is in view.
  useEffect(() => {
    if (!visible || !container.current) return;
    let map: maplibregl.Map;
    try {
      map = new maplibregl.Map({
        container: container.current,
        style: MAP_STYLE,
        center: [75.8, 26.9],
        zoom: 6,
        attributionControl: { compact: true, customAttribution: 'Terrain: Mapterhorn' },
        interactive,
        maxPitch: 80,
        cooperativeGestures: false,
      });
    } catch (error) {
      setFailed((error as Error).message || 'This browser cannot draw maps (WebGL is off).');
      return;
    }
    mapRef.current = map;
    try {
      if (interactive) map.addControl(new maplibregl.NavigationControl({ showCompass: true, visualizePitch: true }), 'bottom-right');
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
      setReady(false);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  // Lines.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    const source = map.getSource('rg-lines') as maplibregl.GeoJSONSource | undefined;
    source?.setData({
      type: 'FeatureCollection',
      features: lines
        .filter((line) => line.coordinates.length >= 2)
        .map((line) => ({
          type: 'Feature' as const,
          properties: {
            id: line.id,
            style: line.style,
            width: LINE_PAINT[line.style].width,
            arrows: line.arrows ?? LINE_PAINT[line.style].arrows,
            faded: Boolean(line.faded),
            ...(line.color ? { color: line.color } : {}),
          },
          geometry: { type: 'LineString' as const, coordinates: line.coordinates },
        })),
    });
  }, [lines, ready]);

  // Solids (3D only).
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    const source = map.getSource('rg-solids') as maplibregl.GeoJSONSource | undefined;
    source?.setData({
      type: 'FeatureCollection',
      features: solids.map((solid) => ({
        type: 'Feature' as const,
        properties: { id: solid.id, color: solid.color, height: solid.heightM },
        geometry: { type: 'Polygon' as const, coordinates: [footprint(solid)] },
      })),
    });
  }, [solids, ready]);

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
      const created = new maplibregl.Marker({ element, anchor, offset: marker.kind === 'label' ? [12, 0] : [0, 0] }).setLngLat([marker.lng, marker.lat]).addTo(map);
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
    if (!follow) map.easeTo({ pitch: mode === '3d' ? 64 : 0, bearing: mode === '3d' ? -20 : 0, duration: 900 });
  }, [mode, ready, follow]);

  // Frame the points.
  const frameKey = (frame ?? []).map((point) => `${point.lat.toFixed(4)},${point.lng.toFixed(4)}`).join(';');
  const paddingKey = `${padding.top},${padding.right},${padding.bottom},${padding.left}`;
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready || follow || !frame || frame.length === 0) return;
    if (frame.length === 1) {
      map.easeTo({ center: [frame[0]!.lng, frame[0]!.lat], zoom: 14, duration: 700 });
      return;
    }
    const bounds = new maplibregl.LngLatBounds([frame[0]!.lng, frame[0]!.lat], [frame[0]!.lng, frame[0]!.lat]);
    for (const point of frame) bounds.extend([point.lng, point.lat]);
    map.fitBounds(bounds, { padding, maxZoom: mode === '3d' ? 15.5 : 15, duration: 800, pitch: mode === '3d' ? 64 : 0, bearing: mode === '3d' ? -20 : 0 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [frameKey, paddingKey, ready, follow === null || follow === undefined]);

  // Follow a moving point.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready || !follow) return;
    const camera = { center: [follow.lng, follow.lat] as [number, number], zoom: follow.zoom ?? 16, bearing: follow.bearing ?? map.getBearing(), pitch: follow.pitch ?? (mode === '3d' ? 64 : 0) };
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
      {!ready && !failed ? <div className="mapview__loading" aria-hidden="true" /> : null}
      {failed ? <div className="mapview__failed">{failed}</div> : null}
    </div>
  );
}
