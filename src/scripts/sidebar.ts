import { filterMarkers, type FilterOpts } from '../lib/filters';
import { escapeHtml } from '../lib/escape';
import { refText } from '../lib/i18n-references';
import translationsJson from '../../data/translations.json';
import { STATUS_COLORS, statusLabel } from '../lib/popup';
import type { Lang, Marker, Status } from '../lib/types';

interface Registry {
  markers: Marker[];
  focusMarker(id: string): void;
  applyFilter(visible: Set<string>): void;
  openPopup(id: string): void;
}

function reg(): Registry {
  return (window as unknown as Record<string, Registry>).__banholivre as Registry;
}

const root = document.getElementById('bl-sidebar') as HTMLElement;
const lang: Lang = document.documentElement.lang.startsWith('pt') ? 'pt' : 'en';
const ui: Record<string, string> = JSON.parse(root.dataset.ui as string);

const listEl = document.getElementById('bl-list') as HTMLElement;
const searchEl = document.getElementById('bl-search') as HTMLInputElement;
const filterBar = document.getElementById('bl-filters') as HTMLElement;

const opts: FilterOpts = { status: 'todos', query: '' };

function render(): void {
  const markers = reg().markers;
  const visible = filterMarkers(markers, opts);
  reg().applyFilter(new Set(visible.map((m) => m.id)));

  // group by praia, keep praia order of first appearance
  const groups = new Map<string, Marker[]>();
  for (const m of visible) {
    if (!groups.has(m.praia)) groups.set(m.praia, []);
    groups.get(m.praia)!.push(m);
  }

  listEl.innerHTML = '';
  if (visible.length === 0) {
    listEl.innerHTML = `<p class="bl-empty">${ui.noResults}</p>`;
    return;
  }
  for (const [praia, items] of groups) {
    const h = document.createElement('h3');
    h.textContent = praia;
    listEl.appendChild(h);
    for (const m of items) {
      const btn = document.createElement('button');
      btn.className = 'bl-item';
      btn.dataset.pointId = m.id;
      btn.innerHTML = `<span class="dot" style="background:${STATUS_COLORS[m.status]}"></span>
        <span><b>${escapeHtml(statusLabel(m.status, lang))}</b> ${escapeHtml(refText(m, lang, translationsJson))}</span>`;
      btn.addEventListener('click', () => {
        reg().focusMarker(m.id);
        reg().openPopup(m.id);
      });
      listEl.appendChild(btn);
    }
  }
}

searchEl.addEventListener('input', () => {
  opts.query = searchEl.value;
  render();
});

for (const btn of filterBar.querySelectorAll<HTMLButtonElement>('button[data-status]')) {
  btn.addEventListener('click', () => {
    opts.status = btn.dataset.status as Status | 'todos';
    for (const b of filterBar.querySelectorAll('button')) b.classList.toggle('active', b === btn);
    render();
  });
}

const start = () => render();
if (reg()?.markers) start();
else document.addEventListener('banholivre:map-ready', start, { once: true });
void root;
