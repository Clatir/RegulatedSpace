/** The sizes of the interface, one step for each press of Ctrl+Plus or Ctrl+Minus (D52). */
export const ZOOMS = [0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2] as const

/** On the settings told to the page after a press of the keys: this size could not be written down. */
export interface UnsavedZoom {
  zoomUnsaved?: true
}

/** A factor read back from a file or a computation is not exactly the step it was. */
const NEAR = 0.005

/** The next size up (1) or down (−1), the same one at the end of the steps; 0 = as designed. */
export function zoomStep(now: number, by: 1 | -1 | 0): number {
  if (by === 0) return 1
  return (by > 0 ? ZOOMS.find((z) => z > now + NEAR) : ZOOMS.findLast((z) => z < now - NEAR)) ?? now
}

export const zoomWords = (zoom: number): string => `${Math.round(zoom * 100)}%`
