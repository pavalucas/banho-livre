import { normalize } from './matching';
import type { Marker, Status } from './types';

export interface FilterOpts {
  status?: Status | 'todos';
  query?: string;
}

export function filterMarkers(markers: Marker[], opts: FilterOpts): Marker[] {
  const query = normalize(opts.query ?? '');
  const status = opts.status;
  return markers.filter((m) => {
    if (status && status !== 'todos' && m.status !== status) return false;
    if (query && !normalize(m.praia).includes(query) && !normalize(m.referencia).includes(query)) return false;
    return true;
  });
}
