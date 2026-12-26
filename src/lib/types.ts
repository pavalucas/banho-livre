export type Status = 'propria' | 'impropria' | 'amostragem-nao-realizada';

export interface ScrapedPoint {
  praia: string;
  referencia: string;
  status: Status;
}

export interface Bulletin {
  cidade: string;
  /** ISO date (YYYY-MM-DD) of the bulletin */
  atualizadoEm: string;
  fonte: string;
  pontos: ScrapedPoint[];
}

export interface CoordsPoint {
  /** stable id, format `<praiaSlug>--<refSlug>` */
  id: string;
  praia: string;
  referencia: string;
  lat: number;
  lng: number;
}

export interface CoordsFile {
  /** beach centroids, keyed by praia slug — fallback for future use */
  beaches: Record<string, { lat: number; lng: number }>;
  points: CoordsPoint[];
}

export interface Marker {
  id: string;
  praia: string;
  referencia: string;
  status: Status;
  lat: number;
  lng: number;
  matchedBy: 'exact' | 'fuzzy';
}

export interface JoinResult {
  markers: Marker[];
  unmatched: ScrapedPoint[];
}
