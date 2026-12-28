// adapted from RD src/main/windows/navigation.ts @ 36452d6
/**
 * The window stays on its own page: a link clicked in it, a file or a link dropped on it never loads in the window, and
 * no new window opens from it. In the development run its own address (the dev server's) may reload.
 */
import type { WebContents } from 'electron'

export function keepOnPage(contents: Pick<WebContents, 'setWindowOpenHandler' | 'on'>, devUrl: string | null): void {
  contents.setWindowOpenHandler(() => ({ action: 'deny' }))
  const dev = devUrl ? originOf(devUrl) : null
  contents.on('will-navigate', (e, url) => {
    // The same origin only (scheme, host, port) – never a prefix of the text: an address that only begins with the dev
    // server's (a longer port, its address used as a user name) is elsewhere.
    if (!dev || originOf(url) !== dev) e.preventDefault()
  })
}

/** The origin of an address; null – not an address (or one without an origin of its own, as file: or data:). */
function originOf(url: string): string | null {
  try {
    const o = new URL(url).origin
    return o && o !== 'null' ? o : null
  } catch {
    return null
  }
}
