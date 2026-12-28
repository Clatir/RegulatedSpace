/** The recording's shortcut (D21): one that no game and no Polish letter uses. */

const MODIFIERS = ['Ctrl', 'Alt', 'Shift'] as const
const KEY = /^(F([1-9]|1\d|2[0-4])|[A-Z0-9]|Insert|Num[0-9]|PageUp|PageDown|Home|End)$/

/**
 * Two modifiers and a key, or one modifier with an F key. Ctrl+Alt is AltGr, which writes „ą” or „ł” with a letter;
 * a single modifier with a letter is taken by games and programs; Alt+F4 closes the game.
 */
export function shortcutAllowed(text: string): boolean {
  const parts = text.split('+')
  const key = parts.pop()!
  if (!KEY.test(key) || new Set(parts).size !== parts.length || !parts.every((p) => (MODIFIERS as readonly string[]).includes(p))) return false
  const f = /^F\d+$/.test(key)
  if (parts.includes('Ctrl') && parts.includes('Alt') && !f) return false
  if (parts.length === 1) return f && !(parts[0] === 'Alt' && key === 'F4') && parts[0] !== 'Shift'
  return parts.length >= 2
}

/** What was pressed in the settings, in the order the shortcut is written; null while only modifiers are held. */
export function shortcutOf(e: { ctrlKey: boolean; altKey: boolean; shiftKey: boolean; metaKey: boolean; code: string }): string | null {
  if (e.metaKey) return null
  const key = /^Key([A-Z])$/.exec(e.code)?.[1] ?? /^Digit(\d)$/.exec(e.code)?.[1] ?? (/^Numpad(\d)$/.exec(e.code) ? `Num${e.code.slice(6)}` : e.code)
  if (!KEY.test(key)) return null
  return [e.ctrlKey && 'Ctrl', e.altKey && 'Alt', e.shiftKey && 'Shift', key].filter(Boolean).join('+')
}
