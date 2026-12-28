/** Made-up browser profiles, the way Chrome and Firefox keep their add-ons, in a folder of the test. */
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'

function write(file: string, value: unknown): void {
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file, JSON.stringify(value))
}

/** LOCALAPPDATA and APPDATA that hold two add-ons of Chrome, one of Firefox and a damaged Edge profile. */
export function browserAddonsEnv(): { LOCALAPPDATA: string; APPDATA: string } {
  const root = mkdtempSync(join(tmpdir(), 'rs-e2e-addons-'))
  const local = join(root, 'Local')
  const roaming = join(root, 'Roaming')
  const chrome = join(local, 'Google', 'Chrome', 'User Data')
  write(join(chrome, 'Local State'), { profile: { info_cache: { Default: { name: 'Domowy' } } } })
  write(join(chrome, 'Default', 'Preferences'), {
    extensions: {
      settings: {
        aaaabbbbccccddddeeeeffffgggghhhh: { state: 1, manifest: { name: 'Zmyślony blokujący reklamy', version: '3.2.1' } },
        bbbbccccddddeeeeffffgggghhhhaaaa: { state: 0, manifest: { name: 'Zmyślone kupony', version: '1.0' } }
      }
    }
  })
  const edge = join(local, 'Microsoft', 'Edge', 'User Data')
  write(join(edge, 'Local State'), { profile: { info_cache: { Default: { name: 'Praca' } } } })
  mkdirSync(join(edge, 'Default'), { recursive: true })
  writeFileSync(join(edge, 'Default', 'Preferences'), '{ to nie jest JSON')
  write(join(roaming, 'Mozilla', 'Firefox', 'Profiles', 'abcd1234.default', 'extensions.json'), {
    addons: [{ id: '{00000000-0000-4000-8000-000000000001}', type: 'extension', active: true, version: '2.0', location: 'app-profile', defaultLocale: { name: 'Zmyślony słownik' } }]
  })
  return { LOCALAPPDATA: local, APPDATA: roaming }
}
