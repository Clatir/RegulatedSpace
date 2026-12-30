// The made-up computer of „Co zamula” for tests/fakes/fake-agent.mjs: what the agent reads, what the service changes and
// remembers while it runs, and a recording with a stutter in it. Every name, path and number here is invented; only the
// usual names of Windows are real.
//
//   RS_FAKE_BOOT=brak     Windows wrote no measurement of the newest start
//   RS_FAKE_TROUBLE=<text>  every change in force has this trouble
//   RS_FAKE_BUSY=<name>   the services, tasks and startup entries of this name answer a change with „zmienione”
//   RS_FAKE_SERVICES_MS=<n>  how long the list of services is read
//   RS_FAKE_SERVICES_FAIL=<n>  only the first n readings of it succeed
//   RS_FAKE_FRAMES=<text>  the frames of games are not recorded, and this is why
//   RS_FAKE_FREEZE=1      the game stands still while the recording is saved
//   The rest of „Diagnoza” has its own switches: tests/fakes/diagnosis-data.mjs, and Windows' own settings: system-data.mjs.
//
// „Stan drukarki domowej” never stops when it is told to. Of the processes VirtualBoxVM.exe and czat.exe do not close when
// they are asked, notatki.exe has a window that belongs to an administrator, and czat.exe can be ended only with Windows' consent.
// As in the helper, a process is called by the description of its file, without one by the name of the file without „.exe”;
// a recording always has the name of the file.
import { randomBytes } from 'node:crypto'
import { writeFileSync } from 'node:fs'
import { createDiagnosisData } from './diagnosis-data.mjs'
import { createSystemData } from './system-data.mjs'

const GB = 1024 ** 3
const MB = 1024 ** 2
const DAY = 24 * 60 * 60_000
const HOUR = 60 * 60_000

export const WARNINGS = {
  vanguard: 'Bez Vanguarda nie uruchomi się League of Legends ani Valorant, dopóki go nie włączysz i nie uruchomisz komputera ponownie.',
  zabezpieczenia: 'To część zabezpieczeń komputera. Bez niej wirusy mogą działać niezauważone.',
  onedrive: 'OneDrive przestanie synchronizować pliki, więc dane Twoich aplikacji nie trafią do chmury ani na inne urządzenia.',
  tailscale: 'Komputer zniknie z Twojej sieci Tailscale i nie połączysz się z nim z innych urządzeń.',
  ssh: 'Nie połączysz się z tym komputerem przez SSH, a klucze trzeba będzie podawać za każdym razem.',
  argus: 'Argus Monitor steruje wentylatorami. Bez niego działają według ustawień płyty głównej, głośniej albo za wolno.'
}
const guarded = (id) => (id ? { id, warning: WARNINGS[id] } : null)

const PF = 'C:\\Program Files'
const PF86 = 'C:\\Program Files (x86)'
const APPDATA = 'C:\\Users\\Test\\AppData'
const PROGRAMS = {
  onedrive: `${APPDATA}\\Local\\Microsoft\\OneDrive\\OneDrive.exe`,
  security: 'C:\\Windows\\System32\\SecurityHealthSystray.exe',
  games: `${PF86}\\Gwiazdozbiór\\gwiazdozbior.exe`,
  reader: `${PF86}\\Czytnik kanałów\\czytnik.exe`,
  notes: `${PF}\\Notatki na pulpicie\\notatki.exe`,
  messenger: `${APPDATA}\\Local\\Komunikator\\komunikator.exe`,
  voice: `${APPDATA}\\Local\\Czat głosowy\\czat.exe`,
  printer: `${PF}\\Drukarka domowa\\panel.exe`,
  argus: `${PF86}\\ArgusMonitor\\ArgusMonitor.exe`,
  oldChat: `${PF}\\Stary czat\\czat.exe`,
  backup: `${PF}\\Zmyślona Kopia\\kopia.exe`
}

const startup = (source, name, shown, program, publisher, extra = {}) => ({
  id: `${source}:${name}`,
  name: shown,
  program,
  publisher,
  protected: null,
  changeId: null,
  source,
  command: program ? `"${program}"` : name,
  enabled: true,
  delayMinutes: null,
  gone: false,
  ...extra
})

const task = (path, extra = {}) => ({
  id: `task:${path}`,
  name: path.slice(path.lastIndexOf('\\') + 1),
  path,
  program: null,
  publisher: null,
  command: null,
  protected: null,
  changeId: null,
  enabled: true,
  running: false,
  hidden: false,
  microsoft: path.startsWith('\\Microsoft\\'),
  atStart: false,
  lastRun: null,
  nextRun: null,
  ...extra
})

const service = (key, name, extra = {}) => ({
  id: `service:${key}`,
  key,
  name,
  program: null,
  publisher: null,
  description: null,
  protected: null,
  changeId: null,
  start: 'auto',
  triggered: false,
  running: true,
  pid: null,
  windows: false,
  changeable: 'tak',
  why: null,
  only: null,
  ...extra
})

const svchost = 'C:\\Windows\\System32\\svchost.exe'
/** Of the short list (D20): one change and its effect, as WindowsServices.cs has them. */
const checked = (only, why) => ({ windows: true, program: svchost, publisher: 'Microsoft Corporation', changeable: 'zgoda', why, only })

/** `event`: a line of the agent that answers nothing. */
export function createSlowData(env = process.env, event = () => undefined) {
  const now = Date.now()

  const startupList = [
    startup('run-user', 'OneDrive', 'Microsoft OneDrive', PROGRAMS.onedrive, 'Microsoft Corporation', { protected: guarded('onedrive'), command: `"${PROGRAMS.onedrive}" /background` }),
    startup('run-machine', 'SecurityHealth', 'Ikona zabezpieczeń Windows', PROGRAMS.security, 'Microsoft Windows', { protected: guarded('zabezpieczenia') }),
    startup('run-user', 'Gwiazdozbiór', 'Gwiazdozbiór – klient gier', PROGRAMS.games, 'Zmyślone Gry sp. z o.o.', { command: `"${PROGRAMS.games}" -cicho` }),
    startup('run-machine-32', 'CzytnikKanalow', 'Czytnik kanałów', PROGRAMS.reader, 'Zmyślona Firma'),
    startup('folder-user', 'Notatki na pulpicie.lnk', 'Notatki na pulpicie', PROGRAMS.notes, null),
    startup('folder-common', 'Panel drukarki.lnk', 'Panel drukarki', PROGRAMS.printer, 'Drukarka domowa SA'),
    startup('run-user', 'StaryAktualizator', 'StaryAktualizator', null, null, { command: `${PF}\\Stary program\\aktualizator.exe /w-tle`, gone: true }),
    startup('run-machine', 'ArgusMonitor', 'Argus Monitor', PROGRAMS.argus, 'Argotronic UG', { protected: guarded('argus') }),
    startup('store', 'Zmyslony.Komunikator', 'Komunikator', PROGRAMS.messenger, 'Zmyślony Komunikator', { enabled: false }),
    startup('run-user', 'StaryCzat', 'Stary czat', PROGRAMS.oldChat, 'Zmyślony Czat Inc.', { enabled: false }),
    startup('run-user', 'CzatGlosowy', 'Czat głosowy', PROGRAMS.voice, 'Zmyślony Czat Inc.')
  ]
  // A long list: the last entry then lies far below what the window can show.
  if (env.RS_FAKE_MANY) startupList.splice(-1, 0, ...Array.from({ length: 30 }, (_, i) => startup('run-user', `Dodatek${i}`, `Zmyślony dodatek ${i + 1}`, `${PF}\\Dodatek ${i + 1}\\dodatek.exe`, null)))

  const tasks = [
    task('\\Gwiazdozbiór\\Aktualizacja przy logowaniu', { atStart: true, program: `${PF86}\\Gwiazdozbiór\\aktualizator.exe`, command: `"${PF86}\\Gwiazdozbiór\\aktualizator.exe" /sprawdz`, publisher: 'Zmyślone Gry sp. z o.o.', lastRun: now - 5 * HOUR }),
    task('\\Czytnik kanałów\\Codzienne sprawdzanie', { program: PROGRAMS.reader, command: `"${PROGRAMS.reader}" /sprawdz`, publisher: 'Zmyślona Firma', lastRun: now - DAY, nextRun: now + 8 * HOUR }),
    task('\\Zmyślona Kopia\\Kopia co godzinę', { program: PROGRAMS.backup, command: `"${PROGRAMS.backup}" /godzinowa`, publisher: 'Zmyślona Kopia', running: true, atStart: true, lastRun: now - HOUR / 3, nextRun: now + HOUR / 2 }),
    task('\\OneDrive Standalone Update Task', { atStart: true, program: PROGRAMS.onedrive, command: `"${PROGRAMS.onedrive}" /update`, publisher: 'Microsoft Corporation', protected: guarded('onedrive'), lastRun: now - 2 * DAY }),
    task('\\Stary program\\Przypomnienie', { enabled: false, command: `${PF}\\Stary program\\przypomnienie.exe` }),
    task('\\Microsoft\\Windows\\Defrag\\ScheduledDefrag', { command: 'C:\\Windows\\System32\\defrag.exe -c -h -o', nextRun: now + 3 * DAY }),
    task('\\Microsoft\\Windows\\UpdateOrchestrator\\Schedule Scan', { hidden: true, atStart: true, command: 'C:\\Windows\\System32\\usoclient.exe StartScan', lastRun: now - 3 * HOUR })
  ]

  const services = [
    service('GwiazdaUpdater', 'Aktualizacje Gwiazdozbioru', { program: `${PF86}\\Gwiazdozbiór\\usluga.exe`, publisher: 'Zmyślone Gry sp. z o.o.', description: 'Sprawdza, czy są nowe wersje gier.', pid: 2140 }),
    service('KopiaDomowa', 'Zmyślona Kopia – usługa', { program: PROGRAMS.backup, publisher: 'Zmyślona Kopia', description: 'Kopiuje wybrane foldery na dysk D:.', pid: 2388 }),
    service('CzytnikPomoc', 'Pomocnik czytnika kanałów', { program: `${PF86}\\Czytnik kanałów\\pomocnik.exe`, publisher: 'Zmyślona Firma', start: 'manual', triggered: true, running: false }),
    service('DrukarkaStatus', 'Stan drukarki domowej', { program: `${PF}\\Drukarka domowa\\status.exe`, publisher: 'Drukarka domowa SA', start: 'delayed', pid: 3012 }),
    service('vgc', 'vgc', { program: `${PF}\\Riot Vanguard\\vgc.exe`, publisher: 'Riot Games, Inc.', start: 'manual', running: false, protected: guarded('vanguard'), changeable: 'zgoda', why: WARNINGS.vanguard }),
    service('ArgusMonitorService', 'Argus Monitor Service', { program: `${PF86}\\ArgusMonitor\\ArgusControlService.exe`, publisher: 'Argotronic UG', protected: guarded('argus'), changeable: 'zgoda', why: WARNINGS.argus, pid: 1880 }),
    service('sshd', 'OpenSSH SSH Server', { program: `${PF}\\OpenSSH\\sshd.exe`, publisher: 'Microsoft Corporation', protected: guarded('ssh'), changeable: 'zgoda', why: WARNINGS.ssh, pid: 4120 }),
    service('WinDefend', 'Usługa antywirusowa Microsoft Defender', { windows: true, program: `${PF}\\Windows Defender\\MsMpEng.exe`, publisher: 'Microsoft Corporation', protected: guarded('zabezpieczenia'), changeable: 'nie', why: 'To część zabezpieczeń komputera. Program nigdy ich nie zmienia.', pid: 1204 }),
    service('WSearch', 'Windows Search', { ...checked('delayed', 'Wyszukiwanie ruszy kilka minut po starcie. Do tego czasu znajdzie mniej.'), start: 'auto', pid: 5332 }),
    service('Spooler', 'Bufor wydruku', { ...checked('manual', 'Do czasu uruchomienia usługi nie da się drukować, także do PDF.'), pid: 2604 }),
    service('Dhcp', 'Klient DHCP', { windows: true, program: svchost, publisher: 'Microsoft Corporation', changeable: 'nie', why: 'To usługa Windowsa spoza sprawdzonej listy.', pid: 988 }),
    service('CosBezPliku', 'CosBezPliku', { windows: true, start: 'manual', running: false, changeable: 'nie', why: 'Nie wiadomo, do jakiego programu należy ta usługa.' })
  ]

  const addons = [
    { id: 'eksplorator:{1}', where: 'eksplorator', profile: null, name: 'Pakowanie plików – menu', version: '23.1', enabled: true, program: `${PF}\\Pakowacz\\menu.dll`, changeable: 'tak', why: null, protected: null, changeId: null },
    { id: 'eksplorator:{2}', where: 'eksplorator', profile: null, name: 'Znaczki synchronizacji kopii', version: null, enabled: true, program: `${PF}\\Zmyślona Kopia\\nakladki.dll`, changeable: 'tak', why: null, protected: null, changeId: null },
    { id: 'eksplorator:{3}', where: 'eksplorator', profile: null, name: 'Podgląd projektów', version: '2.0', enabled: null, program: `${PF}\\Stary program\\podglad.dll`, changeable: 'nie', why: 'Nie udało się odczytać, czy ten dodatek działa, więc program go nie zmienia.', protected: null, changeId: null }
  ]

  const facts = { hypervisor: true, coreIsolation: true, fastStartup: true, powerPlan: 'Zrównoważony', memoryTotal: 16 * GB, memoryUsed: 9.4 * GB, virtualBox: { running: 1, memoryBytes: 4 * GB } }

  const sensors = [
    { id: 'karta:0', kind: 'karta', name: 'NVIDIA GeForce GTX 1660', celsius: 47, health: null, detail: '' },
    { id: 'dysk:0', kind: 'dysk', name: 'Zmyślony SSD 500 GB', celsius: null, health: null, detail: 'Brak danych. Dysk nie podał temperatury.' },
    { id: 'dysk:1', kind: 'dysk', name: 'Zmyślony HDD 1 TB', celsius: 38, health: null, detail: '' },
    { id: 'procesor', kind: 'procesor', name: 'Zmyślony procesor, 6 rdzeni', celsius: null, health: null, detail: 'Brak danych. Windows nie podaje tej temperatury bez dodatkowego sterownika, a RegulatedSpace żadnego nie instaluje.' }
  ]
  const health = [
    { id: 'dysk:0', celsius: null, health: 'dobry', detail: 'Zużyte 4% zapasu zapisu.' },
    { id: 'dysk:1', celsius: 38, health: 'uwaga', detail: 'Dysk przeniósł 8 uszkodzonych sektorów. Warto mieć kopię ważnych plików.' }
  ]

  // Ten days ago „Stary czat” was switched off; the starts before and after it were measured.
  const changes = [
    { id: 'a1b2c3d4', at: now - 10 * DAY, what: 'startup', target: 'run-user:StaryCzat', name: 'Stary czat', summary: 'Wyłączono „Stary czat” z autostartu.', delayMinutes: null, state: 'active' },
    { id: 'e5f6a7b8', at: now - 24 * DAY, what: 'service', target: 'service:DrukarkaStatus', name: 'Stan drukarki domowej', summary: 'Usługa „Stan drukarki domowej” rusza z opóźnieniem zamiast od razu.', delayMinutes: null, state: 'undone' }
  ]
  /** How to put back what a change made while this process runs has replaced. */
  const restore = new Map([['a1b2c3d4', () => (entry('run-user:StaryCzat').enabled = true)]])

  const boots = [
    { at: now - 6 * HOUR, ms: env.RS_FAKE_BOOT === 'brak' ? null : 71_400, mainMs: 38_000, kind: 'pelny' },
    { at: now - 1 * DAY - 6 * HOUR, ms: 24_100, mainMs: 15_000, kind: 'szybki' },
    { at: now - 3 * DAY, ms: 68_900, mainMs: 36_000, kind: 'pelny' },
    { at: now - 6 * DAY, ms: null, mainMs: null, kind: null },
    { at: now - 8 * DAY, ms: 74_300, mainMs: 40_000, kind: 'pelny' },
    { at: now - 12 * DAY, ms: 96_800, mainMs: 61_000, kind: 'pelny' },
    { at: now - 15 * DAY, ms: 91_200, mainMs: 57_000, kind: 'pelny' },
    { at: now - 19 * DAY, ms: 99_500, mainMs: 63_000, kind: 'pelny' }
  ]

  const diagnosis = createDiagnosisData(env, { now, lastStart: boots[0].at })
  for (const row of health) Object.assign(row, diagnosis.disks[row.id])

  const impact = [
    { program: PROGRAMS.games, diskBytes: 310 * MB, cpuMs: 6200 },
    { program: PROGRAMS.voice, diskBytes: 140 * MB, cpuMs: 2900 },
    { program: PROGRAMS.onedrive, diskBytes: 95 * MB, cpuMs: 1800 },
    { program: PROGRAMS.reader, diskBytes: 22 * MB, cpuMs: 400 },
    { program: PROGRAMS.argus, diskBytes: 12 * MB, cpuMs: 250 },
    { program: PROGRAMS.security, diskBytes: 3 * MB, cpuMs: 90 }
  ]

  const all = () => [...startupList, ...tasks, ...services, ...addons]
  const entry = (id) => all().find((e) => e.id === id)
  const fail = (code, error) => ({ ok: false, code, error })

  /** What waits for Windows' consent: nothing has happened yet, and it happens once. */
  const tickets = new Map()
  const prepare = (summary, apply, changeId = randomBytes(8).toString('hex')) => {
    const ticketId = randomBytes(8).toString('hex')
    tickets.set(ticketId, { summary, apply: () => apply(changeId) })
    return { ok: true, ticketId, summary, changeId }
  }

  const made = (what, target, summary, delayMinutes, back, id = randomBytes(8).toString('hex'), trouble = null) => {
    const change = { id, at: Date.now(), what, target: target.id, name: target.name, summary, delayMinutes, state: 'active', ...(trouble && { trouble }) }
    changes.unshift(change)
    restore.set(change.id, back)
    return { ok: true, change: { ...change } }
  }

  /** What every change checks first: the entry, its state and the warning of a protected program. */
  const refused = (e, ack) => {
    if (!e) return fail('brak', 'Tego wpisu już nie ma.')
    if (env.RS_FAKE_BUSY === e.name) return fail('zmienione', `Ustawienie „${e.name}” zmieniło się w międzyczasie, więc nic nie ruszam.`)
    if (e.protected?.id === 'zabezpieczenia') return fail('odmowa', 'To część zabezpieczeń komputera. Program nigdy ich nie zmienia.')
    if (e.protected && ack !== true) return fail('ostrzezenie', e.protected.warning)
    return null
  }
  const twice = (e) => (changes.some((c) => c.target === e.id && c.what !== 'stop' && c.state === 'active') ? fail('odmowa', 'RegulatedSpace już to zmienił. Najpierw cofnij poprzednią zmianę.') : null)

  /** Null when it stopped, else why not. */
  const stop = (e) => {
    if (!e.running) return null
    if (e.key === 'DrukarkaStatus') return `Usługa „${e.name}” nie zatrzymała się w 30 s. Zależy od niej: Skaner drukarki domowej.`
    e.running = false
    e.pid = null
    return null
  }

  const commands = {
    'changes.list': ({ wakeReading }) => {
      const waits = changes.some((c) => c.what === 'wake' && c.state === 'active') && system.looking(wakeReading)
      return { ok: true, ...(waits && { wakeReading: waits }), entries: changes.map((c) => ({ ...c, ...(env.RS_FAKE_TROUBLE && c.state === 'active' ? { trouble: env.RS_FAKE_TROUBLE } : {}), ...(waits && c.what === 'wake' && c.state === 'active' ? { reading: true, trouble: 'Windows jeszcze szuka urządzeń, które mogą obudzić komputer. Za chwilę będzie wiadomo, czy ta zmiana jest w mocy.' } : {}) })), gaps: env.RS_FAKE_CHANGES_GAP ? [env.RS_FAKE_CHANGES_GAP] : [] }
    },
    'boot.history': () => ({ ok: true, rows: boots }),
    'startup.impact': () => ({ ok: true, rows: impact }),
    'disks.health': () => ({ ok: true, rows: health }),
    'startup.set': ({ target, state, minutes, ack }) => {
      const e = startupList.find((x) => x.id === target)
      const no = refused(e, ack) ?? twice(e)
      if (no) return no
      if (!e.enabled) return fail('odmowa', 'Ten wpis wyłączono poza RegulatedSpace, więc program go nie zmienia.')
      const summary = state === 'delay' ? `„${e.name}” rusza ${minutes} min po zalogowaniu zamiast od razu.` : `Wyłączono „${e.name}” z autostartu.`
      e.enabled = false
      return made('startup', e, summary, state === 'delay' ? minutes : null, () => (e.enabled = true))
    },
    'task.set': ({ target, ack }) => {
      const e = tasks.find((x) => x.id === target)
      const no = refused(e, ack) ?? twice(e)
      if (no) return no
      if (e.microsoft) return fail('odmowa', 'Zadań Windowsa program nie zmienia.')
      e.enabled = false
      return made('task', e, `Wyłączono zadanie „${e.name}”.`, null, () => (e.enabled = true))
    },
    'service.set': ({ target, start, stopNow, ack }) => {
      const e = services.find((x) => x.id === target)
      if (e && e.changeable === 'nie') return fail('odmowa', e.why)
      if (e?.only && (start !== e.only || stopNow)) return fail('odmowa', 'Dla tej usługi Windowsa sprawdzona jest tylko inna zmiana.')
      const no = refused(e, ack) ?? twice(e)
      if (no) return no
      const summary = start === 'disabled' ? `Wyłączono usługę „${e.name}”.` : `Usługa „${e.name}” rusza ${start === 'delayed' ? 'z opóźnieniem' : 'tylko na żądanie'}.`
      const apply = (id) => {
        const before = { start: e.start, running: e.running, pid: e.pid }
        e.start = start
        const trouble = stopNow === true ? stop(e) : null
        return made('service', e, summary, null, () => Object.assign(e, before), id, trouble)
      }
      return e.changeable === 'zgoda' ? prepare(summary, apply) : apply()
    },
    'service.stop': ({ target, ack }) => {
      const e = services.find((x) => x.id === target)
      if (e && e.changeable === 'nie') return fail('odmowa', e.why)
      if (e?.only) return fail('odmowa', 'Dla tej usługi Windowsa sprawdzona jest tylko inna zmiana.')
      const no = refused(e, ack)
      if (no) return no
      const apply = (id) => {
        const before = { running: e.running, pid: e.pid }
        const trouble = stop(e)
        const change = before.running && !e.running ? made('stop', e, `Zatrzymanie usługi „${e.name}” (${e.key}). Jej start się nie zmienił.`, null, () => Object.assign(e, before), id).change : null
        return { ok: true, running: e.running, trouble, change }
      }
      return e.changeable === 'zgoda' ? prepare(`Zatrzymaj usługę „${e.name}”.`, apply) : apply()
    },
    'addon.set': ({ target, enabled }) => {
      const e = addons.find((x) => x.id === target)
      const no = refused(e, true) ?? twice(e)
      if (no) return no
      if (e.changeable === 'nie' || enabled !== false) return fail('odmowa', e.why ?? 'Dodatek można tylko wyłączyć.')
      e.enabled = false
      return made('addon', e, `Wyłączono dodatek Eksploratora „${e.name}”.`, null, () => (e.enabled = true))
    },
    'process.ticket': ({ pid, born }) => {
      const p = alive(pid, born)
      if (!p) return gone()
      return p.endable === 'zgoda' || fileOf(p) === 'notatki.exe' ? prepare(`Zakończ „${p.name}” (${p.program}).`, () => ended.add(pid)) : fail('odmowa', p.why ?? 'Tego procesu program nie kończy.')
    },
    'change.undo': ({ changeId }) => {
      const c = changes.find((x) => x.id === changeId)
      if (!c || c.state !== 'active') return fail('brak', 'Tej zmiany nie ma już do cofnięcia.')
      if (env.RS_FAKE_BUSY === c.name) return fail('zmienione', `Ustawienie „${c.name}” zmieniono poza programem, więc nic nie ruszam.`)
      const undo = () => {
        restore.get(c.id)?.()
        c.state = 'undone'
        return { ok: true }
      }
      return entry(c.target)?.changeable === 'zgoda' ? prepare(`Cofnij: ${c.summary}`, undo, c.id) : undo()
    }
  }

  const IN_WINDOWS = { publisher: 'Microsoft Windows', endable: 'nie', why: 'To część Windowsa. Bez niej komputer przestaje działać.' }
  const ASKED = { endable: 'nie', why: 'To program chroniony: można go tylko poprosić o zamknięcie.' }
  const processList = [
    ['VirtualBox Virtual Machine', `${PF}\\Oracle\\VirtualBox\\VirtualBoxVM.exe`, 11.5, 4.1 * GB, 1.2 * MB, 0.6 * MB, { publisher: 'Oracle Corporation', windows: 1 }],
    ['Zmyślona Przeglądarka', `${PF}\\Przeglądarka\\przegladarka.exe`, 6.2, 1.3 * GB, 0.1 * MB, 0.4 * MB, { publisher: 'Zmyślona Przeglądarka', windows: 3 }],
    ['Zmyślona Kopia', PROGRAMS.backup, 4.8, 210 * MB, 14 * MB, 9 * MB, { publisher: 'Zmyślona Kopia' }],
    ['Gwiazdozbiór', PROGRAMS.games, 2.1, 640 * MB, 0.3 * MB, 0, { publisher: 'Zmyślone Gry sp. z o.o.', windows: 1 }],
    ['Antimalware Service Executable', `${PF}\\Windows Defender\\MsMpEng.exe`, 1.9, 380 * MB, 2.4 * MB, 0.1 * MB, { publisher: 'Microsoft Corporation', protected: guarded('zabezpieczenia'), endable: 'nie', why: 'To proces usługi „Usługa antywirusowa Microsoft Defender”.', service: 'service:WinDefend' }],
    ['Czat głosowy', PROGRAMS.voice, 1.2, 290 * MB, 0, 0, { publisher: 'Zmyślony Czat Inc.', windows: 1, endable: 'zgoda' }],
    ['Eksplorator Windows', 'C:\\Windows\\explorer.exe', 0.8, 160 * MB, 0, 0, { ...IN_WINDOWS, windows: 2 }],
    ['Menedżer okien pulpitu', 'C:\\Windows\\System32\\dwm.exe', 0.7, 110 * MB, 0, 0, IN_WINDOWS],
    ['notatki', PROGRAMS.notes, 0.1, 85 * MB, 0, 0, { windows: 1 }],
    ['Indeksator wyszukiwania', 'C:\\Windows\\System32\\SearchIndexer.exe', 0.6, 75 * MB, 3.1 * MB, 1.4 * MB, { ...IN_WINDOWS, why: 'To proces usługi „Windows Search”.', service: 'service:WSearch' }],
    ['Microsoft OneDrive', PROGRAMS.onedrive, 0.3, 190 * MB, 0, 0.2 * MB, { publisher: 'Microsoft Corporation', protected: guarded('onedrive'), ...ASKED }],
    ['System', null, 1.4, 12 * MB, 0.8 * MB, 2.2 * MB, { endable: 'nie', why: 'To część Windowsa. Bez niej komputer przestaje działać.' }],
    ['Proces hosta dla usług systemu Windows', svchost, 0.2, 48 * MB, 0, 0, { ...IN_WINDOWS, why: 'To proces usług „Klient DHCP” i „Dziennik zdarzeń systemu Windows”.', service: 'service:Dhcp', services: ['Klient DHCP', 'Dziennik zdarzeń systemu Windows'] }],
    ['Proces hosta dla usług systemu Windows', svchost, 0.1, 21 * MB, 0, 0, { ...IN_WINDOWS, why: 'To proces usługi „Bufor wydruku”.', service: 'service:Spooler', services: ['Bufor wydruku'] }],
    ['Argus Monitor', PROGRAMS.argus, 0.2, 60 * MB, 0, 0, { publisher: 'Argotronic UG', protected: guarded('argus'), windows: 1, ...ASKED }],
    ['status', `${PF}\\Drukarka domowa\\status.exe`, 0.1, 18 * MB, 0, 0, { publisher: 'Drukarka domowa SA', endable: 'nie', why: 'To proces usługi „Stan drukarki domowej”.', service: 'service:DrukarkaStatus' }]
  ].map(([name, program, cpu, memory, read, write, more], i) => ({
    pid: 1000 + i * 4,
    born: String(133_800_000_000_000_000 + i),
    name,
    program,
    publisher: null,
    protected: null,
    unread: false,
    windows: 0,
    endable: 'tak',
    why: null,
    service: null,
    services: [],
    ...more,
    cpu,
    memoryBytes: Math.round(memory),
    readBytesPerSec: Math.round(read),
    writeBytesPerSec: Math.round(write)
  }))
  const fileOf = (p) => p.program?.slice(p.program.lastIndexOf('\\') + 1)
  /** The numbers of the processes that were closed or ended. */
  const ended = new Set()
  const alive = (pid, born) => processList.find((p) => p.pid === pid && p.born === born && !ended.has(pid))
  const gone = () => fail('brak', 'Ten program jest już zamknięty.')

  let samples = 0
  /** A quiet computer with a few programs; every reading moves a little, the same way in every run. */
  const processes = (ms) => {
    samples++
    const wave = (i, amount) => amount * (((samples * 7 + i * 13) % 11) / 10 - 0.5)
    const rows = processList.map(({ cpu, ...p }, i) => ({ ...p, cpuPercent: Math.max(0, Math.round((cpu + wave(i, cpu / 3)) * 10) / 10) })).filter((p) => !ended.has(p.pid))
    return { ok: true, at: Date.now(), ms, cpuPercent: Math.round(rows.reduce((s, r) => s + r.cpuPercent, 0) * 10) / 10, memoryUsed: facts.memoryUsed, memoryTotal: facts.memoryTotal, rows }
  }

  /**
   * Sixty frames a second, a little uneven. While the backup works the game stutters three times, and once a minute earlier
   * with nothing at its limit. How long a frame stays on the screen is how long the next one takes.
   */
  const frames = () => {
    const end = env.RS_FAKE_FREEZE ? 113_500 : 119_750
    const slow = [[68_200, 140], [108_300, 95], [108_800, 310], [109_400, 120]]
    const rows = []
    for (let t = 0, i = 0; t < end; i++) {
      const ms = slow.length && t >= slow[0][0] ? slow.shift()[1] : 16.7 + (((i * 7) % 11) - 5) / 4
      t += ms
      rows.push([Math.round(t * 10) / 10, 500, Math.round(ms * 100) / 100, 16.7, 0])
    }
    rows.forEach((row, i) => (row[3] = rows[i + 1]?.[2] ?? 16.7))
    return rows
  }

  /** Two minutes with one stutter: a backup takes the processor and the disk about ten seconds before the mark. */
  const recording = (startedAt) => {
    const [backup, browser] = [PROGRAMS.backup, `${PF}\\Przeglądarka\\przegladarka.exe`].map((program) => processList.find((p) => p.program === program))
    const samplesOfIt = Array.from({ length: 480 }, (_, i) => {
      const t = i * 250
      const wave = ((i * 37) % 17) - 8
      const stall = t >= 108_000 && t < 111_000
      const drivers = t >= 42_000 && t < 43_500
      return {
        t,
        late: stall && i % 8 === 0 ? 120 : 4,
        cpu: Array.from({ length: 6 }, (_, c) => (stall ? 99 : 38 + wave + c)),
        interrupts: drivers ? 31 : 1 + (i % 3) * 0.4,
        memoryUsed: (10.5 + (stall ? 0.9 : 0) + wave / 60) * GB,
        hardFaults: stall ? 140 : 3,
        disks: [{ name: 'C:', queue: stall ? 7.5 : 0.1, busy: stall ? 100 : 6 + (i % 5), msPerIo: stall ? 180 : 1.2 }],
        gpuBusy: stall ? 41 : 82 + wave / 2,
        gpuMemoryUsed: 3.1 * GB,
        top: [
          [500, stall ? 22 : 34 + wave / 2, 5.2 * GB, 2 * MB, 0, 0, stall ? 40 : 79],
          [backup.pid, stall ? 58 : 1, 0.3 * GB, stall ? 90 * MB : 0, stall ? 30 * MB : 0, stall ? 90 : 0, 0],
          [browser.pid, 3, 0.9 * GB, 0.1 * MB, 0, 1, 2]
        ]
      }
    })
    // The game ended before the recording was saved: nobody can say any more which file it was.
    const origins = { 500: { born: '133799999999999999' }, ...Object.fromEntries([backup, browser].map(({ pid, born, program }) => [pid, { born, program }])) }
    return { format: 1, startedAt, markedAt: 119_750, memoryTotal: 16 * GB, cores: 6, gpu: 'NVIDIA GeForce GTX 1660', processes: { 500: 'Latarnia', [backup.pid]: 'kopia', [browser.pid]: 'przegladarka' }, origins, samples: samplesOfIt, ...(withFrames && { frames: env.RS_FAKE_FRAMES ? { rows: [], why: env.RS_FAKE_FRAMES } : { rows: frames(), why: null, front: [[0, 119_750, 500]], until: 119_750, unmeasured: [], lost: [] } }) }
  }

  const system = createSystemData(env, { changes, made, undo: (changeId) => commands['change.undo']({ changeId }), fail, facts })

  let servicesRead = 0
  let recordingSince = null
  let withFrames = false
  return {
    /** The answer of the agent to `cmd`, null = not a command of „Co zamula”. */
    agent(m) {
      switch (m.cmd) {
        case 'startup.list':
          return { ok: true, entries: startupList, gaps: ['Nie udało się odczytać skrótu „Stary skrót.lnk” w folderze Autostart.'] }
        case 'startup.other':
          return { ok: true, entries: diagnosis.other, gaps: [] }
        case 'tasks.list':
          return { ok: true, entries: tasks, gaps: ['Windows nie pozwala odczytać zadań w folderze „\\Zmyślony dostawca”.'] }
        case 'services.list':
          servicesRead++
          return { delay: Number(env.RS_FAKE_SERVICES_MS ?? 0), reply: () => (servicesRead > Number(env.RS_FAKE_SERVICES_FAIL ?? Infinity) ? fail('blad', 'Windows nie podał listy usług.') : { ok: true, entries: services, gaps: [] }) }
        case 'addons.list':
          return { ok: true, entries: addons, gaps: [] }
        case 'processes.sample':
          return { delay: m.ms, reply: () => processes(m.ms) }
        case 'process.close': {
          const p = alive(m.pid, m.born)
          if (!p) return gone()
          if (p.endable === 'nie' && (!p.protected || p.protected.id === 'zabezpieczenia')) return fail('odmowa', p.why)
          if (p.protected && m.ack !== true) return fail('ostrzezenie', p.protected.warning)
          if (!p.windows) return fail('brak', 'Ten program nie ma okien.')
          if (fileOf(p) === 'notatki.exe') return fail('uprawnienia', 'Okno tego programu działa z prawami administratora.')
          const stays = ['VirtualBoxVM.exe', 'czat.exe'].includes(fileOf(p))
          if (!stays) ended.add(p.pid)
          return { delay: 300, reply: () => ({ ok: true, closed: !stays }) }
        }
        case 'process.kill': {
          const p = alive(m.pid, m.born)
          if (!p) return gone()
          if (p.endable === 'nie' || p.protected) return fail('odmowa', p.why ?? 'Tego programu RegulatedSpace nie kończy siłą.')
          if (p.endable === 'zgoda' || fileOf(p) === 'notatki.exe') return fail('uprawnienia', 'Ten program działa z prawami administratora.')
          ended.add(p.pid)
          return { ok: true }
        }
        case 'addon.open':
          return ['chrome', 'edge', 'firefox'].includes(m.where) && typeof m.profile === 'string' ? { ok: true, page: m.where !== 'chrome', address: m.where === 'firefox' ? 'about:addons' : `${m.where}://extensions` } : fail('argument', 'Nieznana przeglądarka.')
        case 'sensors.read':
          return { ok: true, rows: sensors }
        case 'system.facts':
          return { ok: true, ...facts }
        case 'rec.start':
          recordingSince = Date.now()
          withFrames = m.frames === true
          if (withFrames) setTimeout(() => event({ type: 'rec.frames', on: !env.RS_FAKE_FRAMES, why: env.RS_FAKE_FRAMES ?? null }), 50)
          return { ok: true }
        case 'rec.stop':
          recordingSince = null
          return { ok: true }
        case 'rec.mark':
          if (recordingSince === null) return fail('brak', 'Nagrywanie jest wyłączone.')
          writeFileSync(m.out, JSON.stringify(recording(Date.now() - 120_000)))
          return { ok: true }
        default:
          return system.agent(m) ?? (m.cmd === 'boot.delays' ? null : m.cmd === 'diagnosis.read' ? system.joined(diagnosis.answer(m.cmd)) : diagnosis.answer(m.cmd))
      }
    },
    /** Windows' consent to a prepared change, only with the words the service gave it. */
    consent({ ticketId, summary }) {
      const t = tickets.get(ticketId)
      if (!t || t.summary !== summary) return fail('bilet', 'Bilet jest nieważny.')
      tickets.delete(ticketId)
      if (env.RS_FAKE_CONSENT === 'deny') return fail('zgoda', 'Nie wyrażono zgody w oknie Windowsa, więc nic się nie zmieniło.')
      t.apply()
      return { ok: true }
    },
    active: () => changes.filter((c) => c.state === 'active' && c.what !== 'stop').length,
    /** The answer of the service, null = not a command of „Co zamula”. */
    service(call) {
      return commands[call?.cmd]?.(call) ?? system.service(call) ?? (call?.cmd === 'boot.delays' ? diagnosis.answer(call.cmd) : null)
    }
  }
}
