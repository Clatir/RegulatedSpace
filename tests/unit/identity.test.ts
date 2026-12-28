import { describe, expect, it } from 'vitest'
import { IDENTITIES, resolveIdentity } from '../../src/main/identityRules'

describe('tożsamość uruchomienia', () => {
  it('zainstalowany program (spakowany ze znacznikiem) jest produkcyjny i tylko on sprawdza aktualizacje', () => {
    const i = resolveIdentity({ isPackaged: true, markerExists: true, userDataEnv: undefined })
    expect(i).toMatchObject({ kind: 'production', name: 'RegulatedSpace', appUserModelId: 'app.regulatedspace.desktop', updates: true, installed: true, userDataOverride: null })
  })

  it('zainstalowany program z RS_USER_DATA zostaje produkcyjny i bierze folder testu', () => {
    const i = resolveIdentity({ isPackaged: true, markerExists: true, userDataEnv: 'C:\\Users\\Test\\dane' })
    expect(i.kind).toBe('production')
    expect(i.userDataOverride).toBe('C:\\Users\\Test\\dane')
  })

  it('RS_USER_DATA bez znacznika to tożsamość testowa', () => {
    for (const isPackaged of [false, true]) {
      const i = resolveIdentity({ isPackaged, markerExists: false, userDataEnv: '/tmp/x' })
      expect(i).toMatchObject({ kind: 'test', name: 'RegulatedSpace Test', appUserModelId: 'app.regulatedspace.desktop.test', updates: false, installed: false, userDataOverride: '/tmp/x' })
    }
  })

  it('bez znacznika i bez folderu testu to tożsamość deweloperska; pusty napis to brak folderu', () => {
    for (const userDataEnv of [undefined, '', '   ']) {
      const i = resolveIdentity({ isPackaged: false, markerExists: false, userDataEnv })
      expect(i).toMatchObject({ kind: 'development', name: 'RegulatedSpace Dev', appUserModelId: 'app.regulatedspace.desktop.dev', updates: false, userDataOverride: null })
    }
    // A marker beside an unpacked run means nothing.
    expect(resolveIdentity({ isPackaged: false, markerExists: true, userDataEnv: undefined }).kind).toBe('development')
  })

  it('każda tożsamość ma inną nazwę i inny identyfikator', () => {
    const all = Object.values(IDENTITIES)
    expect(new Set(all.map((i) => i.name)).size).toBe(all.length)
    expect(new Set(all.map((i) => i.appUserModelId)).size).toBe(all.length)
  })
})
