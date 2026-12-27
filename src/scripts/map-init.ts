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

const bulletin = bulletinJson as Bulletin;
const coords = coordsJson as CoordsFile;

interface Boot {
  lang: 'pt' | 'en';
  atualizadoEm: string;
}
export function initMap(basemapStyle: string): maplibregl.Map {
  const { markers } = joinBulletin(bulletin, coords);
  const boot = { lang: document.documentElement.lang.startsWith('pt') ? ('pt' as const) : ('en' as const), atualizadoEm: bulletin.atualizadoEm };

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
      new maplibregl.Marker({ element: el })
        .setLngLat([m.lng, m.lat])
        .setPopup(new maplibregl.Popup({ offset: 16 }).setHTML(popupHtml(m, boot.lang, boot.atualizadoEm)))
        .addTo(map);
    }
    // map registry for the sidebar and other UI scripts (Task 9)
    (window as unknown as Record<string, unknown>).__banholivre = {
      markers,
      focusMarker(id: string) {
        const m = markers.find((x) => x.id === id);
        if (!m) return;
        map.flyTo({ center: [m.lng, m.lat], zoom: 15 });
      },
    };
    document.dispatchEvent(new CustomEvent('banholivre:map-ready'));
  });
  return map;
}
