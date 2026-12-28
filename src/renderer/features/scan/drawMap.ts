/** Draws the engine's tiles. Files are solid in their kind's colour, open folders are frames with a name on top. */
import type { MapTile } from '@shared/api'
import { formatSize } from '@shared/format'
import { THEME_TOKENS as t } from '@shared/theme'
import { kindToken } from './parts'

/** `a` over `b` by the given share. */
function mix(a: string, b: string, share: number): string {
  const channel = (at: number) =>
    Math.round(parseInt(a.slice(at, at + 2), 16) * share + parseInt(b.slice(at, at + 2), 16) * (1 - share))
      .toString(16)
      .padStart(2, '0')
  return `#${channel(1)}${channel(3)}${channel(5)}`
}

function fit(ctx: CanvasRenderingContext2D, text: string, width: number): string {
  if (ctx.measureText(text).width <= width) return text
  let lo = 0
  let hi = text.length
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1
    if (ctx.measureText(`${text.slice(0, mid)}…`).width <= width) lo = mid
    else hi = mid - 1
  }
  return lo > 0 ? `${text.slice(0, lo)}…` : ''
}

export interface DrawState {
  tiles: ReadonlyArray<MapTile>
  open: ReadonlySet<number>
  selected: number
  hover: number
}

export const tileLabel = (tile: MapTile): string => (tile.id < 0 ? 'Mniejsze rzeczy' : tile.name)

export function drawMap(canvas: HTMLCanvasElement, width: number, height: number, ratio: number, s: DrawState): void {
  const w = Math.round(width * ratio)
  const h = Math.round(height * ratio)
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w
    canvas.height = h
  }
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
  ctx.clearRect(0, 0, width, height)
  ctx.textBaseline = 'middle'

  const label = (text: string, x: number, y: number, max: number) => {
    const shown = fit(ctx, text, max)
    if (shown) ctx.fillText(shown, x, y)
  }

  s.tiles.forEach((tile, i) => {
    // Half a pixel off each side leaves a gap of one between neighbours.
    const x = tile.x + 0.5
    const y = tile.y + 0.5
    const tw = Math.max(0, tile.w - 1)
    const th = Math.max(0, tile.h - 1)
    if (tw <= 0 || th <= 0) return
    const small = tile.id < 0
    const colour = small ? t.lineStrong : t[kindToken(tile.kind)]
    const frame = s.open.has(i)
    ctx.fillStyle = frame ? mix(colour, t.bg, 0.24) : colour
    ctx.fillRect(x, y, tw, th)
    if (frame) {
      ctx.strokeStyle = mix(colour, t.bg, 0.55)
      ctx.lineWidth = 1
      ctx.strokeRect(x + 0.5, y + 0.5, tw - 1, th - 1)
    }
    if (tw < 44 || th < 17) return
    ctx.fillStyle = frame || small ? t.fg : t.onAccent
    if (frame) {
      // The engine leaves a band for the name only in a folder large enough.
      if (tile.w < 56 || tile.h < 40) return
      ctx.font = '600 11.5px Inter, system-ui, sans-serif'
      const size = formatSize(tile.alloc)
      const sizeWidth = ctx.measureText(size).width
      const room = tw - 12
      const nameWidth = Math.min(ctx.measureText(tile.name).width, room)
      label(tile.name, x + 5, y + 9.5, room)
      if (nameWidth + sizeWidth + 10 <= room) {
        ctx.font = '400 11.5px Inter, system-ui, sans-serif'
        ctx.fillText(size, x + 5 + nameWidth + 8, y + 9.5)
      }
      return
    }
    ctx.font = '600 11.5px Inter, system-ui, sans-serif'
    label(tileLabel(tile), x + 5, y + 10, tw - 9)
    if (th >= 33) {
      ctx.font = '400 11px Inter, system-ui, sans-serif'
      label(formatSize(tile.alloc), x + 5, y + 24, tw - 9)
    }
  })

  const ring = (i: number, strong: boolean) => {
    const tile = s.tiles[i]
    if (!tile) return
    const inset = strong ? 1.5 : 1
    const box = [tile.x + inset, tile.y + inset, Math.max(1, tile.w - 2 * inset), Math.max(1, tile.h - 2 * inset)] as const
    if (strong) {
      // Dark under light: the ring is seen on every colour.
      ctx.strokeStyle = t.bg
      ctx.lineWidth = 5
      ctx.strokeRect(...box)
    }
    ctx.strokeStyle = t.fg
    ctx.lineWidth = strong ? 2 : 1
    ctx.strokeRect(...box)
  }
  if (s.hover !== s.selected) ring(s.hover, false)
  ring(s.selected, true)
}
