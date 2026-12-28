import { describe, expect, it } from 'vitest'
import { shortcutAllowed, shortcutOf } from '../../src/shared/shortcut'
import { DEFAULT_SHORTCUT, SettingsPatch } from '../../src/main/settings'

const pressed = (code: string, m: Partial<Record<'ctrlKey' | 'altKey' | 'shiftKey' | 'metaKey', boolean>> = {}) => ({ ctrlKey: false, altKey: false, shiftKey: false, metaKey: false, code, ...m })

describe('shortcut of the recording', () => {
  it('takes the default one and refuses those of Polish letters, games and Windows', () => {
    expect(shortcutAllowed(DEFAULT_SHORTCUT)).toBe(true)
    for (const ok of ['Ctrl+F8', 'Alt+Shift+R', 'Ctrl+Alt+F10', 'Ctrl+Shift+Num5']) expect(shortcutAllowed(ok), ok).toBe(true)
    for (const no of ['Ctrl+Alt+A', 'Ctrl+Alt+L', 'Alt+F4', 'F9', 'A', 'Ctrl+C', 'Shift+F9', 'Ctrl+Shift', 'Ctrl+Ctrl+F9', 'Win+Shift+S', '', 'Ctrl++F9']) expect(shortcutAllowed(no), no).toBe(false)
  })

  it('reads the keys by their place, so the Polish layout changes nothing', () => {
    expect(shortcutOf(pressed('F9', { ctrlKey: true, shiftKey: true }))).toBe('Ctrl+Shift+F9')
    expect(shortcutOf(pressed('KeyR', { altKey: true, shiftKey: true }))).toBe('Alt+Shift+R')
    expect(shortcutOf(pressed('Numpad5', { ctrlKey: true }))).toBe('Ctrl+Num5')
    expect(shortcutOf(pressed('ShiftLeft', { shiftKey: true }))).toBeNull()
    expect(shortcutOf(pressed('KeyR', { metaKey: true }))).toBeNull()
  })

  it('a setting with a forbidden shortcut is refused', () => {
    expect(SettingsPatch.safeParse({ recording: { shortcut: 'Ctrl+Alt+A' } }).success).toBe(false)
    expect(SettingsPatch.safeParse({ recording: { shortcut: 'Ctrl+Shift+F9' } }).success).toBe(true)
  })
})
