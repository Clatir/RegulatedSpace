// The made-up computer of „Diagnoza” for tests/fakes/slow-data.mjs: a monitor below what it can do, memory below what it
// says, a program that crashes, a disk that is getting worse. Every name, path and number here is invented.
//
//   RS_FAKE_LAPTOP=1      there is a battery, and the computer runs from it
//   RS_FAKE_QUIET=1       nothing crashed, nothing delayed the start and everything is as it should be
//   RS_FAKE_SILENT=1      the computer answers none of the questions of „Diagnoza”
//   RS_FAKE_OLD=1         the helper is 0.2.0, as after an update of the program without Windows' consent
const GB = 1024 ** 3
const TB = 1000 ** 4
const MIN = 60_000
const HOUR = 60 * MIN
const DAY = 24 * HOUR

const PF = 'C:\\Program Files'
const PF86 = 'C:\\Program Files (x86)'
const GAMES = `${PF86}\\Gwiazdozbiór\\gwiazdozbior.exe`
const VOICE = 'C:\\Users\\Test\\AppData\\Local\\Czat głosowy\\czat.exe'
const LANTERN = 'D:\\Gry\\Latarnia\\Latarnia.exe'

export const DISK_KEYS = { ssd: '1111aaaa2222bbbb', hdd: '3333cccc4444dddd' }

export function createDiagnosisData(env, { now, lastStart }) {
  const quiet = !!env.RS_FAKE_QUIET
  const silent = !!env.RS_FAKE_SILENT
  const no = { ok: false, code: 'system', error: 'Windows nie odpowiedział.' }

  const delay = (at, phase, kind, name, path, totalMs, extraMs) => ({ at, phase, kind, name, path, totalMs, extraMs })
  const delays = [
    delay(lastStart, 'start', 'program', 'Gwiazdozbiór – klient gier', GAMES, 14_200, 9_300),
    delay(lastStart, 'start', 'usluga', 'Zmyślona Kopia – usługa', `${PF}\\Zmyślona Kopia\\kopia.exe`, 6_100, 2_400),
    delay(lastStart - 3 * DAY, 'start', 'program', 'Gwiazdozbiór – klient gier', GAMES, 11_000, 6_200),
    delay(lastStart - 8 * DAY, 'start', 'sterownik', 'Zmyślony sterownik dźwięku', 'C:\\Windows\\System32\\drivers\\dzwiek.sys', 3_900, 1_100),
    delay(lastStart - HOUR, 'zamykanie', 'program', 'Czat głosowy', VOICE, 21_000, 18_500),
    delay(lastStart - 2 * DAY, 'wybudzanie', 'sterownik', 'Zmyślona karta sieciowa', 'C:\\Windows\\System32\\drivers\\siec.sys', 2_800, 1_900)
  ]

  const crash = (days, program, path, module) => ({ at: now - days * DAY, kind: 'awaria', program, path, module })
  const troubles = [
    crash(1, 'Latarnia.exe', LANTERN, 'karta_graficzna.dll'),
    crash(2, 'Latarnia.exe', LANTERN, 'karta_graficzna.dll'),
    crash(5, 'Latarnia.exe', LANTERN, 'Latarnia.exe'),
    { at: now - 3 * DAY, kind: 'zawieszenie', program: 'gwiazdozbior.exe', path: GAMES },
    { at: now - 4 * DAY, kind: 'wylaczenie', stopCode: 0, button: true, sleeping: false },
    { at: now - 2 * DAY, kind: 'karta', driver: 'nvlddmkm' },
    { at: now - 6 * DAY, kind: 'pamiec', programs: [{ name: 'VirtualBoxVM.exe', bytes: 9 * GB }, { name: 'przegladarka.exe', bytes: 4 * GB }] },
    { at: now - 7 * DAY, kind: 'dysk', what: 'powtorka', disk: 1, driver: 'disk' }
  ]

  const module = (place) => ({ bytes: 8 * GB, declared: 3200, running: quiet ? 3200 : 2133, place })
  const facts = {
    displays: [{ id: '\\\\.\\DISPLAY1', name: 'Zmyślony Monitor 27', width: 2560, height: 1440, hz: quiet ? 144 : 60, bestHz: 144, dynamic: false }],
    memory: { modules: [module('DIMM 0'), module('DIMM 1')], slots: 4 },
    systemDisk: { id: 'dysk:0', name: 'Zmyślony SSD 500 GB', spins: false },
    powerMode: env.RS_FAKE_LAPTOP ? 'oszczedny' : 'zrownowazony',
    savingPlan: false,
    onBattery: !!env.RS_FAKE_LAPTOP,
    bios: { date: '2023-05-14', version: '1.40' },
    batteries: env.RS_FAKE_LAPTOP ? [{ name: 'BAT-1', maker: 'Zmyślone Ogniwa', designed: 56_000, full: 43_100, milliwattHours: true, cycles: 312 }] : [],
    zones: null,
    cards: [{ name: 'NVIDIA GeForce GTX 1660', heat: false, power: false, slowed: false, idle: true }],
    gaps: []
  }

  const none = { used: null, spare: null, errors: null, written: null, moved: null, waiting: null, lost: null }
  return {
    /** Joined to the rows of `disks.health` by the disk's id. */
    disks: env.RS_FAKE_OLD ? {} : {
      'dysk:0': { key: DISK_KEYS.ssd, serial: true, numbers: { ...none, used: 4, spare: 100, errors: 0, written: 18.4 * TB } },
      'dysk:1': { key: DISK_KEYS.hdd, serial: true, numbers: { ...none, moved: 8, waiting: 0, lost: 0 } }
    },
    other: [
      { id: 'once-user:Dokończ instalację', source: 'once-user', name: 'Dokończ instalację', command: `"${PF}\\Drukarka domowa\\instalator.exe" /koniec`, program: `${PF}\\Drukarka domowa\\instalator.exe`, publisher: 'Drukarka domowa SA', gone: false },
      ...(quiet ? [] : [{ id: 'logon-init:C:\\Stare\\dodatek.exe', source: 'logon-init', name: 'C:\\Stare\\dodatek.exe', command: 'C:\\Stare\\dodatek.exe', program: null, publisher: null, gone: true }])
    ],
    /** The answer to a command of „Diagnoza”, null = not one of them. */
    answer(cmd) {
      switch (cmd) {
        case 'boot.delays':
          if (env.RS_FAKE_OLD) return { ok: false, code: 'nieznane', error: 'Pomocnik nie zna takiego polecenia.' }
          return silent ? no : { ok: true, rows: quiet ? [] : delays, gaps: [] }
        case 'troubles.list':
          return silent ? no : { ok: true, rows: quiet ? [] : troubles, since: now - 30 * DAY, partial: [], gaps: [] }
        case 'diagnosis.read':
          return silent ? { ok: true, displays: null, memory: null, systemDisk: null, powerMode: null, savingPlan: null, onBattery: null, bios: null, batteries: null, zones: null, cards: null, gaps: ['Nie udało się zapytać baterii o jej stan.'] } : { ok: true, ...facts }
        default:
          return null
      }
    }
  }
}
