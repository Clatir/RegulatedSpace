/**
 * The size of the whole interface (D52). The keys are taken in the main process, before the page and whatever field has the
 * focus; the settings keep the size, and every change of them – by a key or on the page – reaches the window from here.
 */
import type { Input } from 'electron'
import type { Settings } from '@shared/api'
import { zoomStep, type UnsavedZoom } from '@shared/zoom'

/** What is used of Electron's `webContents`. */
export interface ZoomContents {
  on(event: 'before-input-event', cb: (e: { preventDefault(): void }, input: Input) => void): unknown
  on(event: 'did-navigate', cb: () => void): unknown
  setZoomFactor(factor: number): void
  isDestroyed(): boolean
}

export interface ZoomDeps {
  settings: { get(): Settings; update(change: (now: Settings) => Partial<Settings>): Promise<Settings>; hold(part: Partial<Settings>): void; onChange(cb: (s: Settings) => void): unknown }
  /** Tells the page about a size that could not be kept. */
  tell: (settings: Settings & UnsavedZoom) => void
  log: (message: string, detail?: unknown) => void
}

export interface Zoom {
  factor(): number
  attach(contents: ZoomContents): void
}

type Pressed = Pick<Input, 'type' | 'key' | 'code' | 'control' | 'alt' | 'shift' | 'meta' | 'modifiers'>

/** Ctrl+Plus = 1, Ctrl+Minus = −1, Ctrl+0 = 0, anything else null. By the sign and not the key's place: layouts differ. */
export function zoomKey(i: Pressed): 1 | -1 | 0 | null {
  // AltGr is Ctrl+Alt on a Polish keyboard: it writes a letter.
  if (i.type !== 'keyDown' || !i.control || i.alt || i.meta || i.modifiers.some((m) => m.toLowerCase() === 'altgr')) return null
  if (i.key === '+' || i.key === '=') return 1
  if (i.key === '-' || i.key === '_') return -1
  // Without NumLock the same key is Ctrl+Insert, and with Shift it can be the shortcut of the recording.
  if (!i.shift && (i.key === '0' || i.code === 'Digit0')) return 0
  return null
}

export function createZoom(d: ZoomDeps): Zoom {
  let now = d.settings.get().zoom
  let contents: ZoomContents | null = null
  const apply = (factor: number): void => {
    now = factor
    if (contents && !contents.isDestroyed()) contents.setZoomFactor(factor)
  }
  d.settings.onChange((s) => {
    if (s.zoom !== now) apply(s.zoom)
  })
  const step = async (by: 1 | -1 | 0): Promise<void> => {
    try {
      // From the size there is when its turn comes: two quick presses are two steps.
      await d.settings.update(() => ({ zoom: zoomStep(now, by) }))
    } catch (e) {
      d.log('nie udało się zapisać wielkości interfejsu', e)
      apply(zoomStep(now, by))
      // Without this the next change of anything else would bring the size from the file back.
      d.settings.hold({ zoom: now })
      d.tell({ ...d.settings.get(), zoomUnsaved: true })
    }
  }
  return {
    factor: () => now,
    attach: (to) => {
      contents = to
      to.on('before-input-event', (e, input) => {
        const by = zoomKey(input)
        if (by === null) return
        e.preventDefault()
        // A held key is one step.
        if (!input.isAutoRepeat && zoomStep(now, by) !== now) void step(by)
      })
      // Chromium keeps a size of its own for the page's address: ours is said again before the page is drawn.
      to.on('did-navigate', () => to.setZoomFactor(now))
    }
  }
}
