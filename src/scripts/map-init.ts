import * as maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
// Vite bundles maplibre into one file, breaking its relative worker URL —
// point it at the real worker via an ?url asset import (version-locked).
import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';

maplibregl.setWorkerUrl(maplibreWorkerUrl);
import bulletinJson from '../../data/rio-de-janeiro.json';
import coordsJson from '../../data/coords.json';
import { joinBulletin } from '../lib/matching';
import { popupHtml, STATUS_COLORS } from '../lib/popup';
import type { Bulletin, CoordsFile } from '../lib/types';
import beachesRaw from '../../data/beaches.geojson?raw';
import translationsJson from '../../data/translations.json';

const bulletin = bulletinJson as Bulletin;
const coords = coordsJson as CoordsFile;

interface Boot {
  lang: 'pt' | 'en';
  atualizadoEm: string;
}
export function initMap(basemapStyle: string): maplibregl.Map {
  const { markers } = joinBulletin(bulletin, coords);
  const boot = { lang: document.documentElement.lang.startsWith('pt') ? ('pt' as const) : ('en' as const), atualizadoEm: bulletin.atualizadoEm };
  const markerObjs = new Map<string, maplibregl.Marker>();

  const map = new maplibregl.Map({
    container: 'map',
    style: basemapStyle,
    center: [-43.28, -22.99],
    zoom: 10.2,
    attributionControl: { compact: true },
  });
  map.addControl(new maplibregl.NavigationControl(), 'top-right');
  map.on('load', () => {
    for (const m of markers) {
      const el = document.createElement('div');
      el.className = 'bl-marker';
      el.style.background = STATUS_COLORS[m.status];
      markerObjs.set(
        m.id,
        new maplibregl.Marker({ element: el })
          .setLngLat([m.lng, m.lat])
          .setPopup(new maplibregl.Popup({ offset: 16 }).setHTML(popupHtml(m, boot.lang, boot.atualizadoEm, translationsJson)))
          .addTo(map),
      );
    }
    // beach sub-segments: colored where sampled (by the owning point's status),
    // neutral dashed where not sampled — never paint quality INEA didn't claim
    const statusColorById = new Map(markers.map((m) => [m.id, STATUS_COLORS[m.status]]));
    const matchExpr: unknown[] = ['match', ['get', 'pontoId']];
    for (const [id, color] of statusColorById) matchExpr.push(id, color);
    matchExpr.push('#9ca3af');
    map.addSource('beach-segments', { type: 'geojson', data: JSON.parse(beachesRaw) as GeoJSON.FeatureCollection });
    map.addLayer({
      id: 'beach-segments-owned',
      type: 'line',
      source: 'beach-segments',
      filter: ['has', 'pontoId'],
      paint: { 'line-color': matchExpr, 'line-width': 4, 'line-opacity': 0.8 },
    });
    map.addLayer({
      id: 'beach-segments-gap',
      type: 'line',
      source: 'beach-segments',
      filter: ['has', 'gap'],
      paint: { 'line-color': '#9ca3af', 'line-width': 4, 'line-opacity': 0.7, 'line-dasharray': [2, 3] },
    });

    // map registry for the sidebar and other UI scripts (no direct DOM coupling)
    (window as unknown as Record<string, unknown>).__banholivre = {
      markers,
      focusMarker(id: string) {
        const m = markers.find((x) => x.id === id);
        if (!m) return;
        map.flyTo({ center: [m.lng, m.lat], zoom: Math.max(map.getZoom(), 14) });
      },
      openPopup(id: string) {
        markerObjs.get(id)?.togglePopup();
      },
      applyFilter(visible: Set<string>) {
        for (const [id, marker] of markerObjs) {
          if (visible.has(id)) marker.addTo(map);
          else marker.remove();
        }
      },
      locateTo(lat: number, lng: number) {
        map.flyTo({ center: [lng, lat], zoom: 15 });
      },
    };
    document.dispatchEvent(new CustomEvent('banholivre:map-ready'));
  });
  return map;
}
