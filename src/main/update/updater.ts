// adapted from FI src/main/update/updater.ts @ 61accf1
/**
 * Checking, downloading and installing updates. Nothing happens by itself except one look at the list of releases when
 * the app starts, at most every 12 hours; the download and the installation each wait for a click. The switch in the
 * settings stops all of it, also what is under way.
 *
 * In the folder of the app's data: updates\state.json (the last check and what it found), updates\<version>\ (the
 * installer; ready.json beside it once its sum was checked), updates\attempt.json (an installation has been started).
 */
import { existsSync, promises as fs } from 'node:fs'
import { join } from 'node:path'
import { z } from 'zod'
import { errorSentence } from '@shared/systemErrors'
import type { Outcome, UpdateStatus } from '@shared/api'
import { ChecksumError, HttpError, downloadVerified, fetchText, sha256File, type FetchLike } from './download'
import { DOWNLOAD_PREFIX, GITHUB_API, RELEASES_PAGE, REPO, SETUP_ASSET, compareVersions, expectedSha256, isNewerVersion, parseChecksums, parseReleases, parseVersion, type ReleaseInfo } from './releases'

export const CHECK_EVERY_MS = 12 * 60 * 60_000

export interface UpdaterDeps {
  version: string
  updatesDir: string
  /** This copy came from the installer, so the installer can replace it. */
  installed: boolean
  fetch: FetchLike
  /** A stand-in for GitHub in tests: the base of its API, null = the real one. */
  feed: string | null
  startInstaller: (setup: string) => Promise<void>
  quit: () => void
  /** What the end of the program would cut short: the installation waits for it. */
  busy?: () => { what: string }[]
  log: (level: 'info' | 'warn' | 'error', message: string, detail?: unknown) => void
  onStatus: (status: UpdateStatus) => void
  now?: () => number
  stallMs?: number
}

interface Found {
  version: string
  notes: string
}

interface Ready extends Found {
  file: string
  sha256: string
}

const asset = z.object({ name: z.string(), size: z.number(), url: z.string(), sha256: z.string().nullable() })
const stateSchema = z.object({
  checkedAt: z.number().nullable(),
  found: z.object({ version: z.string(), notes: z.string(), setup: asset, sums: asset }).nullable()
})
const readySchema = z.object({ version: z.string(), notes: z.string(), sha256: z.string().regex(/^[0-9a-f]{64}$/) })
const attemptSchema = z.object({ version: z.string() })

async function readJson<T>(path: string, schema: z.ZodType<T>): Promise<T | null> {
  try {
    const r = schema.safeParse(JSON.parse(await fs.readFile(path, 'utf8')))
    return r.success ? r.data : null
  } catch {
    return null
  }
}

const NETWORK_ERROR =
  /net::ERR_|ENOTFOUND|EAI_AGAIN|ECONNREFUSED|ECONNRESET|ETIMEDOUT|ENETUNREACH|EHOSTUNREACH|fetch failed|failed to fetch|terminated|other side closed|socket hang up/i

function describe(e: unknown, during: 'check' | 'download'): string {
  if (e instanceof HttpError) {
    if (e.status === 403 || e.status === 429) return 'GitHub chwilowo ogranicza liczbę zapytań. Spróbuj ponownie za godzinę.'
    return `GitHub odpowiedział błędem ${e.status}. Spróbuj ponownie później.`
  }
  const err = e instanceof Error ? e : new Error(String(e))
  const cause = err.cause as { code?: string; message?: string } | undefined
  if ((err as NodeJS.ErrnoException).code === 'ENOSPC') return 'Na dysku brakuje miejsca na pobranie aktualizacji.'
  if (NETWORK_ERROR.test(`${err.message} ${cause?.code ?? ''} ${cause?.message ?? ''}`))
    return during === 'download' ? 'Połączenie zostało zerwane. Następna próba pobierze tylko resztę pliku.' : 'Brak połączenia z GitHubem. Sprawdź internet i spróbuj ponownie.'
  return errorSentence(err)
}

type Phase = 'idle' | 'checking' | 'current' | 'available' | 'downloading' | 'ready' | 'failed'

export class Updater {
  private phase: Phase = 'idle'
  private enabled = false
  private checkedAt: number | null = null
  private found: ReleaseInfo | null = null
  private ready: Ready | null = null
  private percent = 0
  private error = ''
  private installing = false
  /** What is under way; the switch aborts it. A new one for every stretch of time the updates are on. */
  private running = new AbortController()
  private busy: { kind: 'check' | 'download'; work: Promise<void>; signal: AbortSignal } | null = null

  constructor(private readonly d: UpdaterDeps) {}

  private get now(): number {
    return this.d.now?.() ?? Date.now()
  }

  private path(...names: string[]): string {
    return join(this.d.updatesDir, ...names)
  }

  status(): UpdateStatus {
    if (!this.enabled) return { state: 'off', checkedAt: this.checkedAt }
    if (this.phase === 'failed') return { state: 'failed', error: this.error }
    const about: Found | null = this.phase === 'ready' ? this.ready : this.phase === 'available' || this.phase === 'downloading' ? this.found : null
    if (about) return { state: this.phase as 'available' | 'downloading' | 'ready', version: about.version, notes: about.notes, percent: this.phase === 'downloading' ? this.percent : null }
    return { state: this.phase as 'idle' | 'checking' | 'current', checkedAt: this.checkedAt }
  }

  private set(phase: Phase, error = ''): void {
    this.phase = phase
    this.error = error
    this.d.onStatus(this.status())
  }

  /** The phase that follows from what is known, when nothing is under way. */
  private settle(): void {
    if (this.ready && (!this.found || compareVersions(this.ready.version, this.found.version) >= 0)) this.set('ready')
    else if (this.found) this.set('available')
    else this.set(this.checkedAt == null ? 'idle' : 'current')
  }

  /** What the last run left: its check, a downloaded version, an installation that did not end. */
  async init(enabled: boolean): Promise<void> {
    const { version } = this.d
    const newer = (v: string) => parseVersion(v) != null && isNewerVersion(v, version)
    const state = await readJson(this.path('state.json'), stateSchema)
    this.checkedAt = state?.checkedAt ?? null
    this.found = state?.found && newer(state.found.version) ? state.found : null
    for (const name of await fs.readdir(this.d.updatesDir).catch(() => [] as string[])) {
      if (!parseVersion(name)) continue
      const file = this.path(name, SETUP_ASSET)
      const r = await readJson(this.path(name, 'ready.json'), readySchema)
      if (r && r.version === name && newer(name) && existsSync(file) && (!this.ready || isNewerVersion(name, this.ready.version))) this.ready = { ...r, file }
    }
    const attempt = await readJson(this.path('attempt.json'), attemptSchema)
    await fs.rm(this.path('attempt.json'), { force: true }).catch(() => undefined)
    this.enabled = enabled
    if (attempt && newer(attempt.version)) {
      this.d.log('warn', `instalacja wersji ${attempt.version} nie doszła do skutku`)
      this.set('failed', `Wersja ${attempt.version} nie zainstalowała się i nadal działa ${version}. Sprawdź aktualizacje jeszcze raz albo pobierz instalator ze strony ${RELEASES_PAGE}.`)
    } else this.settle()
    void this.clean()
  }

  /** The start of the app: a look at the list when the last one was over 12 hours ago. */
  async auto(): Promise<void> {
    if (!this.enabled || this.phase === 'failed') return
    // A time in the future (the clock was moved back) does not hold the check off.
    if (this.checkedAt != null && this.checkedAt <= this.now && this.now - this.checkedAt < CHECK_EVERY_MS) return
    await this.check(false)
  }

  setEnabled(on: boolean): void {
    if (on === this.enabled) return
    this.enabled = on
    if (on) {
      this.running = new AbortController()
      this.settle()
      void this.auto()
      return
    }
    this.running.abort()
    this.d.log('info', 'aktualizacje wyłączone')
    this.d.onStatus(this.status())
  }

  /** The app is ending: what has arrived of a download is written out for the next time. */
  async stop(): Promise<void> {
    this.running.abort()
    await this.busy?.work
  }

  /**
   * One thing at a time: a second click joins what is under way, but a download only waits for a check – joined to it, the
   * click would end without a download. `task` learns through `on` whether the updates are still on – after the switch it
   * changes nothing any more.
   */
  private async run(kind: 'check' | 'download', task: (on: () => boolean, signal: AbortSignal) => Promise<void>): Promise<UpdateStatus> {
    // Off and on again: the end of what the switch has cut short, never its result.
    while (this.busy && (this.busy.signal.aborted || (kind === 'download' && this.busy.kind === 'check'))) await this.busy.work
    if (!this.busy) {
      const { signal } = this.running
      if (signal.aborted) return this.status()
      const work = task(() => !signal.aborted, signal).finally(() => (this.busy = null))
      this.busy = { kind, work, signal }
    }
    await this.busy.work
    return this.status()
  }

  async check(byUser = true): Promise<UpdateStatus> {
    if (!this.enabled || this.installing) return this.status()
    return this.run('check', (on, signal) => this.doCheck(byUser, on, signal))
  }

  async download(): Promise<UpdateStatus> {
    if (!this.enabled || this.installing) return this.status()
    return this.run('download', async (on, signal) => {
      if (!this.found && !this.ready) await this.doCheck(true, on, signal)
      if (on() && this.found && !(this.ready && compareVersions(this.ready.version, this.found.version) >= 0)) await this.doDownload(this.found, on, signal)
      else if (on() && this.phase !== 'failed') this.settle()
    })
  }

  private get headers(): Record<string, string> {
    return { 'User-Agent': `RegulatedSpace/${this.d.version}` }
  }

  private async doCheck(byUser: boolean, on: () => boolean, signal: AbortSignal): Promise<void> {
    this.set('checking')
    try {
      const headers = { ...this.headers, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' }
      const text = await fetchText(this.d.fetch, `${this.d.feed ?? GITHUB_API}/repos/${REPO}/releases?per_page=20`, { headers, signal })
      const releases = parseReleases(JSON.parse(text))
      const newest = releases.find((r) => isNewerVersion(r.version, this.d.version)) ?? null
      if (!on()) return
      if (this.ready && !releases.some((r) => r.version === this.ready?.version)) {
        // Taken off the page after it was downloaded: whoever published it does not want it installed.
        this.d.log('warn', `wersja ${this.ready.version} została wycofana`)
        await fs.rm(this.path(this.ready.version), { recursive: true, force: true }).catch(() => undefined)
        this.ready = null
        if (!on()) return
      }
      this.found = newest
      this.checkedAt = this.now
      await this.save()
      if (!on()) return
      this.d.log('info', newest ? `jest nowa wersja ${newest.version}` : 'program jest aktualny')
      this.settle()
    } catch (e) {
      if (!on()) return
      this.d.log('warn', 'sprawdzenie aktualizacji nie udało się', e instanceof Error ? e.message : e)
      // A version already here can be installed without the network, and a check nobody asked for does not hide a known one.
      if (this.ready || (!byUser && this.found)) this.settle()
      else this.set('failed', describe(e, 'check'))
    }
  }

  private checkUrl(url: string): void {
    const { feed } = this.d
    if (!url.startsWith(feed ? `${feed}/` : DOWNLOAD_PREFIX)) throw new Error('Wydanie wskazuje plik spoza strony programu na GitHubie. Program go nie pobierze.')
  }

  private async doDownload(release: ReleaseInfo, on: () => boolean, signal: AbortSignal): Promise<void> {
    this.percent = 0
    this.set('downloading')
    try {
      this.checkUrl(release.sums.url)
      this.checkUrl(release.setup.url)
      const sums = parseChecksums(await fetchText(this.d.fetch, release.sums.url, { headers: this.headers, signal }))
      const sha256 = expectedSha256(release.setup, sums)
      const file = this.path(release.version, SETUP_ASSET)
      await downloadVerified(this.d.fetch, release.setup.url, file, sha256, {
        headers: this.headers,
        signal,
        size: release.setup.size,
        stallMs: this.d.stallMs,
        onProgress: (received) => {
          const percent = Math.floor((received * 100) / Math.max(1, release.setup.size))
          if (percent === this.percent || !on()) return
          this.percent = percent
          this.d.onStatus(this.status())
        }
      })
      await fs.writeFile(this.path(release.version, 'ready.json'), `${JSON.stringify({ version: release.version, notes: release.notes, sha256 }, null, 2)}\n`)
      this.ready = { version: release.version, notes: release.notes, file, sha256 }
      this.d.log('info', `wersja ${release.version} pobrana i sprawdzona`)
      if (on()) this.settle()
      await this.clean()
    } catch (e) {
      if (!on()) return
      this.d.log('warn', 'pobieranie aktualizacji nie udało się', e instanceof Error ? e.message : e)
      this.set('failed', describe(e, 'download'))
    }
  }

  /** „Zainstaluj”: the installer takes over and the app ends. */
  private waitsFor(): string | null {
    const going = this.d.busy?.() ?? []
    return going.length ? `${going.map((b) => b.what).join(' ')} Poczekaj, aż się skończy, albo to przerwij, i zainstaluj aktualizację.` : null
  }

  async install(): Promise<Outcome> {
    const no = (error: string): Outcome => ({ ok: false, error })
    if (!this.enabled) return no('Aktualizacje są wyłączone w ustawieniach.')
    if (!this.d.installed) return no('Ta kopia programu nie pochodzi z instalatora, więc sama się nie zaktualizuje.')
    if (this.installing) return no('Instalacja już się zaczęła.')
    const waits = this.waitsFor()
    if (waits) return no(waits)
    const ready = this.ready
    if (!ready || this.phase !== 'ready') return no('Aktualizacja nie jest jeszcze pobrana.')
    this.installing = true
    try {
      // Checked again now: the file has been lying in a folder any program of the user may write to.
      const actual = await sha256File(ready.file).catch(() => '')
      if (actual !== ready.sha256) {
        this.ready = null
        await fs.rm(this.path(ready.version), { recursive: true, force: true }).catch(() => undefined)
        throw new ChecksumError('Pobrany instalator zmienił się na dysku, więc program go usunął. Pobierz aktualizację jeszcze raz.')
      }
      if (!this.enabled) throw new Error('Aktualizacje są wyłączone w ustawieniach.')
      // The sum of 100 MB takes a moment, enough to click „Skanuj”.
      const begun = this.waitsFor()
      if (begun) {
        this.installing = false
        return no(begun)
      }
      await fs.writeFile(this.path('attempt.json'), `${JSON.stringify({ version: ready.version })}\n`)
      await this.d.startInstaller(ready.file)
    } catch (e) {
      this.installing = false
      this.d.log('error', `instalacja wersji ${ready.version} nie ruszyła`, e instanceof Error ? e.message : e)
      await fs.rm(this.path('attempt.json'), { force: true }).catch(() => undefined)
      if (this.enabled) this.settle()
      return no(e instanceof ChecksumError || !this.enabled ? (e as Error).message : 'Instalator nie uruchomił się. Możliwe, że zatrzymał go program antywirusowy.')
    }
    this.d.log('info', `instalator wersji ${ready.version} uruchomiony, program się zamyka`)
    this.d.quit()
    return { ok: true, value: undefined }
  }

  private async save(): Promise<void> {
    try {
      await fs.mkdir(this.d.updatesDir, { recursive: true })
      const tmp = this.path('state.json.tmp')
      await fs.writeFile(tmp, `${JSON.stringify({ checkedAt: this.checkedAt, found: this.found }, null, 2)}\n`)
      await fs.rename(tmp, this.path('state.json'))
    } catch (e) {
      // Only the 12 hours are lost: the next start asks again.
      this.d.log('warn', 'nie udało się zapisać czasu sprawdzenia aktualizacji', e instanceof Error ? e.message : e)
    }
  }

  /** Installers no longer needed: about 100 MB each. The one that has just installed this version may still be ending. */
  private async clean(): Promise<void> {
    for (const name of await fs.readdir(this.d.updatesDir).catch(() => [] as string[])) {
      if (!parseVersion(name) || name === this.ready?.version || name === this.found?.version) continue
      await fs.rm(this.path(name), { recursive: true, force: true, maxRetries: 10, retryDelay: 500 }).catch(() => undefined)
    }
  }
}
