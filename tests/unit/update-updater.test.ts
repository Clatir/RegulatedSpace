import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { UpdateStatus } from '@shared/api'
import { CHECK_EVERY_MS, Updater, type UpdaterDeps } from '../../src/main/update/updater'
import { fakeRelease, type FakeRelease } from '../helpers/fakeRelease'

let root = ''
let rel: FakeRelease
let clock = Date.UTC(2026, 11, 28, 12)
const seen: UpdateStatus[] = []
const started: string[] = []
let quits = 0
const updaters: Updater[] = []

beforeEach(async () => {
  root = mkdtempSync(join(tmpdir(), 'rs-updater-'))
  rel = await fakeRelease()
  clock = Date.UTC(2026, 11, 28, 12)
  seen.length = started.length = quits = 0
})
afterEach(async () => {
  for (const u of updaters.splice(0)) void u.stop()
  await rel.close()
  rmSync(root, { recursive: true, force: true, maxRetries: 5 })
})

const dir = () => join(root, 'updates')
const setup = (v = '0.1.1') => join(dir(), v, 'RegulatedSpace-Setup.exe')

/** The app started anew on the same folder of data. */
async function start(o: Partial<UpdaterDeps> & { enabled?: boolean } = {}): Promise<Updater> {
  const { enabled = true, ...deps } = o
  const u = new Updater({
    version: '0.1.0',
    updatesDir: dir(),
    installed: true,
    fetch,
    feed: rel.base,
    startInstaller: async (file) => void started.push(file),
    quit: () => void quits++,
    log: () => undefined,
    onStatus: (s) => seen.push(s),
    now: () => clock,
    ...deps
  })
  updaters.push(u)
  await u.init(enabled)
  return u
}

const until = async (what: () => boolean) => {
  for (let i = 0; i < 500 && !what(); i++) await new Promise((r) => setTimeout(r, 10))
  expect(what()).toBe(true)
}

describe('sprawdzanie', () => {
  it('przy starcie najwyżej raz na 12 godzin, na przycisk zawsze', async () => {
    let u = await start()
    expect(u.status()).toEqual({ state: 'idle', checkedAt: null })
    await u.auto()
    expect(u.status()).toEqual({ state: 'available', version: '0.1.1', notes: 'Zmiany w 0.1.1', percent: null })
    clock += CHECK_EVERY_MS - 1
    u = await start()
    // Known from the last check, without asking again.
    expect(u.status()).toMatchObject({ state: 'available', version: '0.1.1' })
    await u.auto()
    expect(rel.hits).toHaveLength(1)
    await u.check()
    expect(rel.hits).toHaveLength(2)
    clock += CHECK_EVERY_MS
    u = await start()
    await u.auto()
    expect(rel.hits).toHaveLength(3)
  })

  it('nic nie pobiera bez kliknięcia', async () => {
    const u = await start()
    await u.auto()
    expect(rel.hits.map((h) => h.url)).toEqual(['/repos/Clatir/RegulatedSpace/releases?per_page=20'])
  })

  it('ta sama wersja: aktualny', async () => {
    const u = await start({ version: '0.1.1' })
    expect(await u.check()).toEqual({ state: 'current', checkedAt: clock })
  })

  it('nieudane sprawdzenie nie liczy się do 12 godzin i mówi zwykłymi słowami, co się stało', async () => {
    rel.fault = { status: 403 }
    const u = await start()
    await u.auto()
    expect(u.status()).toEqual({ state: 'failed', error: 'GitHub chwilowo ogranicza liczbę zapytań. Spróbuj ponownie za godzinę.' })
    rel.fault = {}
    const v = await start()
    await v.auto()
    expect(v.status().state).toBe('available')
    const offline = await start({ version: '0.1.1', fetch: () => Promise.reject(new TypeError('fetch failed')) })
    expect(await offline.check()).toEqual({ state: 'failed', error: 'Brak połączenia z GitHubem. Sprawdź internet i spróbuj ponownie.' })
  })

  it('w zapytaniach nie ma nic o użytkowniku ani komputerze', async () => {
    const u = await start()
    await u.download()
    expect(new Set(rel.hits.map((h) => h.agent))).toEqual(new Set(['RegulatedSpace/0.1.0']))
  })
})

describe('pobieranie', () => {
  it('po kliknięciu pobiera, sprawdza sumę i czeka na „Zainstaluj”; następny start już go ma', async () => {
    const u = await start()
    const end = await u.download()
    expect(end).toEqual({ state: 'ready', version: '0.1.1', notes: 'Zmiany w 0.1.1', percent: null })
    const percents = seen.flatMap((s) => (s.state === 'downloading' ? [s.percent!] : []))
    expect(percents[0]).toBe(0)
    expect(percents.at(-1)).toBe(100)
    expect(started).toEqual([])
    const again = await start()
    expect(again.status().state).toBe('ready')
    await again.download()
    expect(rel.hits.filter((h) => h.url.endsWith('.exe'))).toHaveLength(1)
  })

  it('wydanie wycofane ze strony po pobraniu nie jest już do zainstalowania', async () => {
    const u = await start()
    await u.download()
    // A check that failed says nothing about the release.
    rel.fault = { status: 500 }
    expect((await u.check()).state).toBe('ready')
    rel.fault = {}
    rel.releases = []
    expect((await u.check()).state).toBe('current')
    expect(existsSync(setup())).toBe(false)
    expect(await u.install()).toMatchObject({ ok: false })
    expect(started).toEqual([])
    expect((await start()).status().state).toBe('current')
  })

  it('zła suma: nic nie zostaje na dysku i nie ma czego zainstalować', async () => {
    rel.fault = { wrongSum: true }
    const u = await start()
    expect(await u.download()).toMatchObject({ state: 'failed', error: expect.stringContaining('inną sumę kontrolną') })
    expect(readdirSync(join(dir(), '0.1.1'))).toEqual([])
    expect(await u.install()).toMatchObject({ ok: false })
    expect(started).toEqual([])
  })

  it('wydanie bez sumy: pobieranie nie rusza', async () => {
    rel.fault = { noSum: true }
    const u = await start()
    expect(await u.download()).toMatchObject({ state: 'failed', error: expect.stringContaining('nie zawiera sumy') })
    expect(rel.hits.some((h) => h.url.endsWith('.exe'))).toBe(false)
  })

  it('plik spoza strony programu: odmowa', async () => {
    rel.fault = { foreign: true }
    const u = await start()
    expect(await u.download()).toMatchObject({ state: 'failed', error: expect.stringContaining('spoza strony programu') })
    expect(rel.hits).toHaveLength(1)
  })

  it('zerwane: kolejne kliknięcie dokańcza', async () => {
    rel.fault = { cutAt: 100_000 }
    const u = await start()
    expect(await u.download()).toMatchObject({ state: 'failed', error: expect.stringContaining('tylko resztę') })
    rel.fault = {}
    expect((await u.download()).state).toBe('ready')
    expect(rel.hits.at(-1)!.range).toMatch(/^bytes=\d+-$/)
  })

  it('program zamknięty w trakcie: następny start dokańcza', async () => {
    rel.fault = { hangAt: 100_000 }
    const u = await start()
    void u.download()
    await until(() => seen.some((s) => s.state === 'downloading' && s.percent! > 0))
    await u.stop()
    rel.fault = {}
    expect((await (await start()).download()).state).toBe('ready')
    expect(rel.hits.at(-1)!.range).toMatch(/^bytes=\d+-$/)
  })

  it('„Pobierz” w trakcie samoczynnego sprawdzania: pobiera po nim, nie kończy razem z nim', async () => {
    const u = await start()
    const checking = u.auto()
    expect(u.status().state).toBe('checking')
    expect((await u.download()).state).toBe('ready')
    await checking
    expect(rel.hits.filter((h) => h.url.includes('/releases')).length).toBe(1)
  })

  it('dwa kliknięcia to jedno pobieranie', async () => {
    const u = await start()
    await Promise.all([u.download(), u.download()])
    expect(rel.hits.filter((h) => h.url.endsWith('.exe'))).toHaveLength(1)
  })

  it('stare instalatory znikają po aktualizacji', async () => {
    const u = await start()
    await u.download()
    expect(existsSync(setup())).toBe(true)
    await start({ version: '0.1.1' })
    await until(() => !existsSync(join(dir(), '0.1.1')))
  })
})

describe('wyłącznik', () => {
  it('wyłączone od startu: żadnego połączenia, także po kliknięciu', async () => {
    const u = await start({ enabled: false })
    await u.auto()
    await u.check()
    await u.download()
    expect(await u.install()).toMatchObject({ ok: false, error: expect.stringContaining('wyłączone') })
    expect(u.status()).toEqual({ state: 'off', checkedAt: null })
    expect(rel.hits).toEqual([])
  })

  it('w trakcie pobierania: przerywa i zostaje „off”; po włączeniu można dokończyć', async () => {
    rel.fault = { hangAt: 100_000 }
    const u = await start()
    const p = u.download()
    await until(() => seen.some((s) => s.state === 'downloading' && s.percent! > 0))
    u.setEnabled(false)
    expect((await p).state).toBe('off')
    expect(u.status().state).toBe('off')
    expect(existsSync(setup())).toBe(false)
    const hits = rel.hits.length
    rel.fault = {}
    u.setEnabled(true)
    expect(u.status().state).toBe('available')
    expect((await u.download()).state).toBe('ready')
    // The list is not asked for again: the last check was a moment ago.
    expect(rel.hits.slice(hits).some((h) => h.url.includes('/releases?'))).toBe(false)
  })

  it('w trakcie sprawdzania: wynik już niczego nie zmienia', async () => {
    let answer: (r: Response) => void = () => undefined
    const u = await start({ fetch: () => new Promise((r) => (answer = r)) })
    const p = u.check()
    u.setEnabled(false)
    answer(new Response('[]'))
    expect((await p).state).toBe('off')
    u.setEnabled(true)
    expect(u.status()).toEqual({ state: 'checking', checkedAt: null })
  })
})

describe('instalacja', () => {
  it('uruchamia instalator, potem zamyka program', async () => {
    const u = await start()
    await u.download()
    expect(await u.install()).toEqual({ ok: true, value: undefined })
    expect(started).toEqual([setup()])
    expect(quits).toBe(1)
    expect(await u.install()).toMatchObject({ ok: false })
  })

  it('nie przerywa tego, co trwa: mówi, na co czeka, a potem instaluje', async () => {
    let going = [{ what: 'Trwa skan dysku C:.' }]
    const u = await start({ busy: () => going })
    await u.download()
    expect(await u.install()).toEqual({ ok: false, error: 'Trwa skan dysku C:. Poczekaj, aż się skończy, albo to przerwij, i zainstaluj aktualizację.' })
    expect([started, quits]).toEqual([[], 0])
    // A scan begun while the sum was being counted.
    let asked = 0
    const late = await start({ busy: () => (asked++ ? [{ what: 'Trwa skan dysku C:.' }] : []) })
    expect(await late.install()).toMatchObject({ ok: false, error: expect.stringContaining('Trwa skan') })
    expect([started, quits]).toEqual([[], 0])
    going = []
    expect((await u.install()).ok).toBe(true)
  })

  it('bez pobranej wersji i w kopii spoza instalatora: odmowa z powodem', async () => {
    const u = await start()
    expect(await u.install()).toEqual({ ok: false, error: 'Aktualizacja nie jest jeszcze pobrana.' })
    const copy = await start({ installed: false })
    await copy.download()
    expect(await copy.install()).toMatchObject({ ok: false, error: expect.stringContaining('nie pochodzi z instalatora') })
    expect(quits).toBe(0)
  })

  it('instalator podmieniony po pobraniu: usunięty, nie uruchomiony', async () => {
    const u = await start()
    await u.download()
    writeFileSync(setup(), 'coś innego')
    expect(await u.install()).toMatchObject({ ok: false, error: expect.stringContaining('zmienił się na dysku') })
    expect(started).toEqual([])
    expect(quits).toBe(0)
    expect(existsSync(setup())).toBe(false)
    expect(u.status().state).toBe('available')
  })

  it('instalator nie wystartował: program działa dalej i można spróbować ponownie', async () => {
    const u = await start({ startInstaller: () => Promise.reject(new Error('spawn EACCES')) })
    await u.download()
    expect(await u.install()).toMatchObject({ ok: false, error: expect.stringContaining('nie uruchomił się') })
    expect(quits).toBe(0)
    expect(u.status().state).toBe('ready')
    expect(existsSync(join(dir(), 'attempt.json'))).toBe(false)
  })

  it('po starcie nadal stara wersja: mówi o tym raz, a sprawdzenie wraca do „Zainstaluj”', async () => {
    const u = await start()
    await u.download()
    await u.install()
    const old = await start()
    expect(old.status()).toMatchObject({ state: 'failed', error: expect.stringContaining('0.1.1 nie zainstalowała się i nadal działa 0.1.0') })
    await old.auto()
    expect(old.status().state).toBe('failed')
    expect((await old.check()).state).toBe('ready')
    expect((await start()).status().state).toBe('ready')
  })
})

it('uszkodzone pliki stanu nie zatrzymują startu', async () => {
  mkdirSync(join(dir(), '0.1.1'), { recursive: true })
  mkdirSync(join(dir(), '..\\x'), { recursive: true })
  for (const f of ['state.json', 'attempt.json', '0.1.1/ready.json']) writeFileSync(join(dir(), f), '{"version": 5')
  const u = await start()
  expect(u.status()).toEqual({ state: 'idle', checkedAt: null })
  await u.check()
  expect(JSON.parse(readFileSync(join(dir(), 'state.json'), 'utf8')).found.version).toBe('0.1.1')
})
