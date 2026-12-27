import { STATUS_COLORS } from './popup';
import type { Status } from './types';

export interface SegmentProps {
  praia: string;
  /** present on sampled sub-segments */
  pontoId?: string;
  /** present on unsampled gaps */
  gap?: boolean;
}

const GAP_COLOR = '#9ca3af';

/**
 * Style rule for a beach sub-segment: the owning point's status color,
 * or neutral dashed gray for gaps / points absent from this week's bulletin.
 * Never paints water quality where INEA made no claim.
 */
export function segmentStyle(
  props: SegmentProps,
  statusOf: (id: string) => Status | undefined,
): { color: string; dasharray?: [number, number] } {
  if (props.gap || !props.pontoId) return { color: GAP_COLOR, dasharray: [2, 3] };
  const status = statusOf(props.pontoId);
  if (!status) return { color: GAP_COLOR };
  return { color: STATUS_COLORS[status] };
}
