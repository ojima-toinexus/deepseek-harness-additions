export interface ViewBox {
  left: number
  top: number
  width: number
  height: number
}

export interface MenuPlacement {
  left: number
  top: number
  maxHeight: number
}

export interface PlacementOptions {
  margin: number
  gap: number
  minHeight: number
}

export const DEFAULT_PLACEMENT: PlacementOptions = { margin: 12, gap: 6, minHeight: 200 }

function clamp(value: number, low: number, high: number): number {
  return Math.min(Math.max(value, low), high)
}

export function placeMenu(
  anchor: { left: number; top: number; bottom: number },
  size: { width: number; height: number },
  view: ViewBox,
  options: PlacementOptions = DEFAULT_PLACEMENT,
): MenuPlacement {
  const { margin, gap, minHeight } = options
  const belowTop = anchor.bottom + gap
  const roomBelow = Math.floor(view.top + view.height - margin - belowTop)
  const roomAbove = Math.floor(anchor.top - gap - (view.top + margin))
  const left =
    size.width > 0
      ? clamp(anchor.left, view.left + margin, view.left + view.width - size.width - margin)
      : anchor.left
  if (roomBelow >= minHeight || roomBelow >= roomAbove) {
    return { left, top: belowTop, maxHeight: roomBelow }
  }
  const height = Math.min(size.height, roomAbove)
  return { left, top: anchor.top - gap - height, maxHeight: roomAbove }
}

interface VisualViewportLike {
  readonly offsetLeft: number
  readonly offsetTop: number
  readonly width: number
  readonly height: number
}

export interface WindowLike {
  readonly innerWidth: number
  readonly innerHeight: number
  readonly visualViewport?: VisualViewportLike | null
  matchMedia?(query: string): { matches: boolean }
}

export function viewBoxOf(win: WindowLike): ViewBox {
  const view = win.visualViewport
  if (view === undefined || view === null) {
    return { left: 0, top: 0, width: win.innerWidth, height: win.innerHeight }
  }
  return { left: view.offsetLeft, top: view.offsetTop, width: view.width, height: view.height }
}

export function isCoarsePointer(win: WindowLike): boolean {
  return win.matchMedia?.("(hover: none) and (pointer: coarse)").matches === true
}
