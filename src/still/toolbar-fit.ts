import { fitWidthSlots } from './engine/core.ts';

/** Measurements include real button labels, badge widths, gaps and toolbar padding. */
export function fitToolbarLimit(
  measurements: { limit: number; width: number }[],
  available: number,
  maximum: number,
  previous?: number,
): number {
  return fitWidthSlots(measurements, available, maximum, previous, { grow: 12, shrink: 2, hardMax: 7 });
}
