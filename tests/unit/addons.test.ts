import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { browserAddons } from '../../src/main/slow/addons'

const A = 'a'.repeat(32)
const B = 'b'.repeat(32)
const C = 'c'.repeat(32)
let dir = ''
beforeEach(() => void (dir = mkdtempSync(join(tmpdir(), 'rs-addons-'))))
afterEach(() => rmSync(dir, { recursive: true, force: true }))
const put = (path: string, value: unknown): void => {
  mkdirSync(dirname(join(dir, path)), { recursive: true })
  writeFileSync(join(dir, path), typeof value === 'string' ? value : JSON.stringify(value))
}
const read = (): ReturnType<typeof browserAddons> => browserAddons({ local: join(dir, 'L'), roaming: join(dir, 'R') })
const chrome = 'L/Google/Chrome/User Data'
const profile = (settings: unknown): void => {
  put(`${chrome}/Local State`, { profile: { info_cache: { Default: { name: 'Osoba 1' } } } })
  put(`${chrome}/Default/Preferences`, { extensions: { settings: {} } })
  put(`${chrome}/Default/Secure Preferences`, { extensions: { settings } })
}

describe('add-ons of browsers', () => {
  it('finds nothing and complains about nothing when there is no browser', async () => {
    expect(await read()).toEqual({ entries: [], gaps: [] })
  })

  it('reads names, versions and the state of Chrome, without the parts of the browser and themes', async () => {
    profile({
      [A]: { state: 1, location: 1, manifest: { name: 'Blokada reklam', version: '2.1' } },
      [B]: { location: 1, disable_reasons: [1], manifest: { name: 'Wyłączony', version: '1' } },
      [C]: { state: 1, location: 5, manifest: { name: 'Część Chrome', version: '1' } },
      ['d'.repeat(32)]: { state: 1, location: 1, manifest: { name: 'Motyw', version: '1', theme: {} } },
      ['e'.repeat(32)]: { state: 0, location: 1 }
    })
    const r = await read()
    expect(r.gaps).toEqual([])
    expect(r.entries.map((e) => [e.name, e.enabled, e.version, e.profile])).toEqual([['Blokada reklam', true, '2.1', 'Osoba 1'], ['Wyłączony', false, '1', 'Osoba 1']])
  })

  it('takes a translated name from the add-on, and its id when there is none', async () => {
    profile({ [A]: { state: 1, location: 1, path: `${A}/1.0_0` }, [B]: { state: 1, location: 1, path: `${B}/1_0` } })
    put(`${chrome}/Default/Extensions/${A}/1.0_0/manifest.json`, { name: '__MSG_appName__', version: '1.0', default_locale: 'en' })
    put(`${chrome}/Default/Extensions/${A}/1.0_0/_locales/pl/messages.json`, { appname: { message: 'Tłumacz' } })
    put(`${chrome}/Default/Extensions/${B}/1_0/manifest.json`, { name: '__MSG_x__', version: '1' })
    expect((await read()).entries.map((e) => [e.name, e.enabled])).toEqual([[B, true], ['Tłumacz', true]])
  })

  it('does not know the state when the browser does not say it', async () => {
    profile({ [A]: { location: 1, manifest: { name: 'Nowy format', version: '1' } } })
    expect((await read()).entries[0]!.enabled).toBeNull()
  })

  it('says which profile it could not read and goes on', async () => {
    profile({})
    put(`${chrome}/Default/Secure Preferences`, '{ urwane')
    put('R/Mozilla/Firefox/Profiles/x1.default-release/extensions.json', { addons: [
      { id: 'a@b', type: 'extension', active: true, version: '3', location: 'app-profile', defaultLocale: { name: 'Notatki' } },
      { id: 'm@m', type: 'extension', active: true, location: 'app-builtin', defaultLocale: { name: 'Wbudowany' } },
      { id: 't@t', type: 'theme', active: true, location: 'app-profile', defaultLocale: { name: 'Motyw' } }
    ] })
    const r = await read()
    expect(r.gaps).toEqual(['Nie udało się odczytać dodatków przeglądarki Chrome w profilu „Osoba 1”.'])
    expect(r.entries).toEqual([{ id: 'firefox:x1.default-release:a@b', where: 'firefox', profile: 'default-release', name: 'Notatki', version: '3', enabled: true, program: null, changeable: 'nie', why: 'Ten dodatek włącza się i wyłącza tylko w przeglądarce.', protected: null, changeId: null }])
  })
})
