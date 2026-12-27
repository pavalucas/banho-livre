import { ui, type Lang } from '../i18n/ui';
import { escapeHtml } from './escape';
import { refText, type Translations } from './i18n-references';
import type { Marker } from './types';

export const STATUS_COLORS: Record<Marker['status'], string> = {
  propria: '#16a34a',
  impropria: '#dc2626',
  'amostragem-nao-realizada': '#9ca3af',
};

export function statusLabel(status: Marker['status'], lang: Lang): string {
  if (status === 'propria') return ui[lang].statusPropria;
  if (status === 'impropria') return ui[lang].statusImpropria;
  return ui[lang].statusNa;
}

export function formatDateBR(iso: string): string {
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
}

export function popupHtml(m: Marker, lang: Lang, atualizadoEm: string, translations: Translations = {}): string {
  const t = ui[lang];
  const color = STATUS_COLORS[m.status];
  return `
    <b>${escapeHtml(m.praia)}</b><br/>
    <span class="popup-ref">${t.popupRef}: ${escapeHtml(refText(m, lang, translations))}</span><br/>
    ${t.popupStatus}: <b style="color:${color}">${statusLabel(m.status, lang)}</b>
    · ${t.popupDate}: ${formatDateBR(atualizadoEm)}
  `;
}
