/**
 * „Diagnoza” of „Co zamula”: what may hold the computer back, what delayed its starts, what crashed and how the disks
 * change. Pure: every number comes from a reading, a missing one is „nie wiadomo”, and no gain is ever promised.
 */
import { counted, formatDate, formatDateTime, formatNumber, formatSize, plural, shownName } from './format'
import type { BootRow } from './slow'
import type { TodoItem } from './todo'

// ------------------------------------------------------------------ what the helper reads

export interface DisplayFacts {
  id: string
  name: string | null
  width: number
  height: number
  hz: number | null
  /** The highest at this very resolution, as Windows lists it for this monitor, card and cable. */
  bestHz: number | null
  /** Windows itself moves between two frequencies. */
  dynamic: boolean
}

export interface MemoryModule {
  bytes: number
  /** Millions of transfers per second. */
  declared: number | null
  running: number | null
  place: string | null
}

export type PowerMode = 'oszczedzanie-baterii' | 'oszczedny' | 'zrownowazony' | 'wydajny' | 'gra'

export interface BatteryFacts {
  name: string | null
  maker: string | null
  designed: number | null
  full: number | null
  /** false = the battery counts in a unit of its own, so only the proportion means anything. */
  milliwattHours: boolean
  cycles: number | null
}

export interface Held {
  name: string
  heat: boolean
  power: boolean
}

export interface DiagnosisFacts {
  displays: DisplayFacts[] | null
  memory: { modules: MemoryModule[]; slots: number | null } | null
  systemDisk: { id: string; name: string; spins: boolean | null } | null
  powerMode: PowerMode | null
  /** The older power plan „Oszczędzanie energii”, a switch of its own beside the mode. */
  savingPlan: boolean | null
  onBattery: boolean | null
  /** `date`: „2023-05-14”. */
  bios: { date: string; version: string | null } | null
  batteries: BatteryFacts[] | null
  /** Thermal zones: `percent` 100 = not held back. */
  zones: (Held & { percent: number })[] | null
  /** `slowed`: the hardware has cut the clock at least by half and did not say why. */
  cards: (Held & { slowed: boolean; idle: boolean })[] | null
  gaps: string[]
}

export interface DelayRow {
  at: number
  phase: 'start' | 'zamykanie' | 'usypianie' | 'wybudzanie'
  kind: 'program' | 'sterownik' | 'usluga' | 'urzadzenie' | 'inne'
  name: string
  path: string | null
  totalMs: number | null
  /** How much longer than usual, as Windows counted it. */
  extraMs: number | null
}

export type TroubleRow =
  | { at: number; kind: 'awaria'; program: string; path: string | null; module: string | null }
  | { at: number; kind: 'zawieszenie'; program: string; path: string | null }
  /** `stopCode` 0 = Windows knows of no error of its own. */
  | { at: number; kind: 'wylaczenie'; stopCode: number | null; button: boolean | null; sleeping: boolean | null }
  | { at: number; kind: 'karta'; driver: string | null }
  | { at: number; kind: 'sprzet'; fixed: boolean }
  | { at: number; kind: 'pamiec'; programs: { name: string; bytes: number | null }[] }
  | { at: number; kind: 'dysk'; what: 'reset' | 'powtorka'; disk: number | null; driver: string }

export type TroubleSource = 'wylaczenie' | 'sprzet' | 'sprzet-naprawiony' | 'pamiec' | 'karta' | 'awaria' | 'zawieszenie' | 'reset' | 'powtorka'

export interface Troubles {
  rows: TroubleRow[]
  /** The logs reach at least this far back, ms UTC. */
  since: number
  /** The sources cut by the number of events or by the time, so there may be more of them, and since when theirs were read. */
  partial: { id: TroubleSource; since: number }[]
  gaps: string[]
}

/** The disk's own counters; null = this disk has none like it. */
export interface DiskNumbers {
  used: number | null
  spare: number | null
  errors: number | null
  written: number | null
  moved: number | null
  waiting: number | null
  lost: number | null
}

export interface DiskSample extends DiskNumbers {
  at: number
}

export interface DiskTrend {
  id: string
  name: string
  health: 'dobry' | 'uwaga' | 'zly' | null
  detail: string
  now: DiskNumbers
  /** From earlier openings of the program, in their order; null = none can be told, and `noHistory` says why. */
  before: DiskSample[] | null
  noHistory: NoHistory | null
}

/** An older helper; no serial number; no answer; one number on two disks; the file is held by another program. */
export type NoHistory = 'pomocnik' | 'bez-numeru' | 'cisza' | 'wspolny-numer' | 'plik'

/** The pages of Windows' Settings this program may open: a closed list, no address ever comes from the window. */
export const SETTINGS_PAGES = { ekran: 'ms-settings:display-advanced', zasilanie: 'ms-settings:powersleep', autostart: 'ms-settings:startupapps' } as const
export type SettingsPage = keyof typeof SETTINGS_PAGES

// ------------------------------------------------------------------ what holds the computer back

export interface Finding {
  id: string
  /** `fakt`: told without a judgement. */
  state: 'uwaga' | 'norma' | 'fakt' | 'nieznane'
  /** What was measured. */
  title: string
  /** What it means. */
  meaning: string
  /** How to change it; null = nothing to change or not in this computer's hands. */
  change: string | null
  settings?: SettingsPage
}

const DAY = 24 * 60 * 60_000
/** Windows lists 59 and 60, 143 and 144: a difference this small is the same frequency written in two ways. */
const FASTER = 1.1
/** Without a start from nothing for longer than this, some updates still wait for one. */
export const LONG_WITHOUT_RESTART_DAYS = 14

const percent = (n: number): string => `${formatNumber(n)}%`

const unknown = (id: string, title: string, meaning: string): Finding => ({ id, state: 'nieznane', title, meaning, change: null })

function displayFinding(d: DisplayFacts, i: number, many: boolean, battery: boolean): Finding {
  const id = `ekran-${d.id}`
  const name = (d.name && shownName(d.name)) ?? (many ? `Monitor ${i + 1}` : 'Monitor')
  const size = `${d.width} × ${d.height}`
  if (d.hz === null || d.bestHz === null) return unknown(id, `${name}: częstotliwość nie wiadomo`, 'Windows nie podał, ile razy na sekundę odświeża się obraz.')
  if (d.dynamic) return { id, state: 'norma', title: `${name}: Windows sam dobiera częstotliwość`, meaning: `Włączona jest dynamiczna częstotliwość odświeżania, przy ${size} najwyżej ${d.bestHz}\u00a0Hz.`, change: null }
  if (d.bestHz < d.hz * FASTER) return { id, state: 'norma', title: `${name}: ${d.hz}\u00a0Hz`, meaning: `To najwyższa częstotliwość, jaką ten monitor przyjmie przy ${size}.`, change: null }
  return {
    id,
    state: 'uwaga',
    title: `${name}: ${d.hz}\u00a0Hz, a może ${d.bestHz}\u00a0Hz`,
    meaning: `Przy ${size} obraz odświeża się rzadziej, niż może, więc ruch jest mniej płynny. Programy nie działają przez to wolniej.`,
    change: `Wybierz wyższą częstotliwość w zaawansowanych ustawieniach ekranu.${battery ? ' Na baterii laptop podziała wtedy krócej.' : ''}`,
    settings: 'ekran'
  }
}

/** Some boards write one of the two speeds in transfers and the other in clock ticks, which are half as many. */
const twoMeasures = (m: { declared: number; running: number }): boolean => {
  const [less, more] = [Math.min(m.running, m.declared), Math.max(m.running, m.declared)]
  return Math.abs(less * 2 - more) <= more * 0.02
}

function memoryFindings(memory: DiagnosisFacts['memory']): Finding[] {
  if (!memory?.modules.length) return [unknown('pamiec', 'Pamięć: nie wiadomo', 'Komputer nie podał, jakie ma kości pamięci ani jak szybko działają.')]
  const { modules, slots } = memory
  const out: Finding[] = []
  const known = modules.flatMap((m) => (m.declared !== null && m.running !== null ? [{ declared: m.declared, running: m.running }] : []))
  const slow = known.filter((m) => m.running < m.declared * 0.98)
  const fast = known.find((m) => m.running > m.declared * 1.02)
  const mixed = known.find(twoMeasures)
  if (known.length < modules.length) out.push(unknown('pamiec', 'Szybkość pamięci: nie wiadomo', 'Płyta główna nie podała szybkości wszystkich kości.'))
  else if (mixed) out.push(unknown('pamiec', 'Szybkość pamięci: nie wiadomo', `Płyta główna podaje dwie liczby w różnych miarach (${mixed.running} i ${mixed.declared}), więc nie da się ich porównać.`))
  else if (slow.length) {
    const worst = slow.reduce((a, b) => (b.running / b.declared < a.running / a.declared ? b : a))
    out.push({
      id: 'pamiec',
      state: 'uwaga',
      title: `Pamięć działa na ${worst.running}\u00a0MT/s, a deklaruje ${worst.declared}\u00a0MT/s`,
      meaning: 'Pamięć pracuje wolniej, niż podaje jej producent. Czasem to granica procesora albo płyty głównej, a czasem jej ustawienie.',
      change: 'Sprawdź w BIOS-ie, czy jest włączony profil XMP albo EXPO, i w instrukcji płyty, jaką szybkość obsługuje.'
    })
  } else if (fast)
    out.push({
      id: 'pamiec',
      state: 'norma',
      title: `Pamięć działa na ${fast.running}\u00a0MT/s, szybciej niż podstawowe ${fast.declared}\u00a0MT/s`,
      meaning: 'W BIOS-ie jest więc włączony profil XMP albo EXPO albo ktoś ustawił szybkość ręcznie.',
      change: null
    })
  else
    out.push({
      id: 'pamiec',
      state: 'norma',
      title: `Pamięć działa na ${known[0]!.running}\u00a0MT/s, tyle, ile deklaruje`,
      meaning: 'Część kości deklaruje tylko szybkość podstawową. Jeśli na naklejce kości jest większa liczba (zwykle w MHz), profil XMP albo EXPO w BIOS-ie jest wyłączony.',
      change: null
    })
  const total = formatSize(modules.reduce((a, m) => a + m.bytes, 0))
  const places = slots !== null && slots >= modules.length ? `, gniazd jest ${slots}` : ''
  if (modules.length === 1 && slots === 1) out.push({ id: 'kosci', state: 'fakt', title: `Jest jedna kość pamięci (${total}) i jedno gniazdo`, meaning: 'Drugiej kości nie ma gdzie włożyć, więc niczego tu nie zmienisz.', change: null })
  else if (modules.length === 1)
    out.push({
      id: 'kosci',
      state: 'uwaga',
      title: `Jest jedna kość pamięci (${total}${places})`,
      meaning: 'Przy jednej kości procesor zwykle ma wolniejszy dostęp do pamięci niż przy dwóch. Ile to zmienia, zależy od programu: w części gier dużo, w innych prawie nic.',
      change: 'Pomaga druga taka sama kość. Instrukcja płyty mówi, w które gniazdo ją włożyć.'
    })
  else out.push({ id: 'kosci', state: 'norma', title: `Kości pamięci: ${modules.length} (razem ${total}${places})`, meaning: 'Pamięć jest rozłożona na więcej niż jedną kość.', change: null })
  return out
}

function diskFinding(disk: DiagnosisFacts['systemDisk']): Finding {
  if (!disk || disk.spins === null) return unknown('dysk', 'Rodzaj dysku z Windowsem: nie wiadomo', 'Dysk nie powiedział, czy jest talerzowy.')
  if (!disk.spins) return { id: 'dysk', state: 'norma', title: 'Windows jest na dysku SSD', meaning: disk.name, change: null }
  return {
    id: 'dysk',
    state: 'uwaga',
    title: 'Windows jest na dysku talerzowym',
    meaning: `${disk.name}. Taki dysk czyta drobne pliki dużo wolniej niż SSD, a Windows i programy składają się głównie z nich. To zwykle największy hamulec komputera.`,
    change: 'Zmienia to tylko przeniesienie Windowsa na dysk SSD.'
  }
}

function powerFinding(f: Pick<DiagnosisFacts, 'powerMode' | 'savingPlan' | 'onBattery'>): Finding {
  const id = 'zasilanie'
  const mode = f.powerMode === 'oszczedny' || f.powerMode === 'oszczedzanie-baterii'
  if (!mode && !f.savingPlan) {
    if (f.powerMode === null) return unknown(id, 'Tryb zasilania: nie wiadomo', 'Windows nie podał trybu zasilania z Ustawień.')
    const title = `Tryb zasilania: ${f.powerMode === 'zrownowazony' ? 'zrównoważony' : f.powerMode === 'gra' ? 'tryb gry' : 'wydajność'}`
    if (f.savingPlan === null) return { id, state: 'fakt', title, meaning: 'Tak jest w Ustawieniach. Planu zasilania z Panelu sterowania Windows nie podał.', change: null }
    return { id, state: 'norma', title, meaning: 'Windows nie ogranicza szybkości, żeby oszczędzać prąd.', change: null }
  }
  const title = !mode ? 'Plan zasilania: Oszczędzanie energii' : f.powerMode === 'oszczedny' ? 'Tryb zasilania: oszczędzanie energii' : 'Włączone jest oszczędzanie baterii'
  // The older plan is not on the page of Settings.
  const settings = mode ? { settings: 'zasilanie' as const } : {}
  // On the battery it does what it is there for.
  if (f.onBattery) return { id, state: 'fakt', title, meaning: 'Komputer działa z baterii i celowo zwalnia, żeby starczyła na dłużej.', change: null, ...settings }
  if (f.onBattery === null) return { id, state: 'fakt', title, meaning: 'Windows ogranicza szybkość, żeby oszczędzać prąd. Nie wiadomo, czy komputer działa teraz z baterii.', change: null, ...settings }
  const setting = !mode ? [] : [f.powerMode === 'oszczedny' ? 'Wybierz inny tryb zasilania w Ustawieniach.' : 'Wyłącz je w Ustawieniach.']
  // A brake of its own: it stays on whatever is chosen in Settings.
  const plan = f.savingPlan ? [`Wybierz ${mode ? 'też ' : ''}plan „Zrównoważony” w Panelu sterowania, w Opcjach zasilania.`] : []
  return { id, state: 'uwaga', title, meaning: 'Windows ogranicza szybkość, choć komputer jest podłączony do prądu.', change: [...setting, ...plan].join(' '), ...settings }
}

function restartFinding(boots: { rows: readonly BootRow[] | null; error: string | null }, now: number): Finding {
  const id = 'restart'
  const heading = 'Ostatni pełny start Windowsa'
  if (!boots.rows) return unknown(id, `${heading}: nie wiadomo`, boots.error ?? 'Nie udało się odczytać dziennika startów.')
  const told = boots.rows.filter((b) => b.kind !== null)
  const full = told.filter((b) => b.kind === 'pelny').reduce<number | null>((a, b) => (a === null || b.at > a ? b.at : a), null)
  // Every start the log still has was a quick one: then the last full one is older than all of them.
  const at = full ?? told.reduce<number | null>((a, b) => (a === null || b.at < a ? b.at : a), null)
  if (at === null) return unknown(id, `${heading}: nie wiadomo`, 'W dzienniku Windowsa nie ma startu, o którym wiadomo, jakiego był rodzaju.')
  const unsure = boots.rows.filter((b) => b.kind === null && b.at > at).reduce<number | null>((a, b) => (a === null || b.at > a ? b.at : a), null)
  const days = Math.floor((now - at) / DAY)
  // It may have been the full one itself.
  if (unsure !== null && (full === null || days >= LONG_WITHOUT_RESTART_DAYS))
    return unknown(id, `${heading}: nie wiadomo`, `Windows nie zapisał, jaki był start z ${formatDate(unsure)}.${full === null ? '' : ` Ostatni, o którym wiadomo, że był pełny: ${formatDate(full)}.`}`)
  const ago = days < 1 ? 'dziś albo wczoraj' : `${counted(days, 'dzień', 'dni', 'dni')} temu`
  const title = full === null ? `${heading}: dawniej niż ${days < 1 ? formatDate(at) : ago}` : `${heading}: ${ago} (${formatDate(at)})`
  if (days < LONG_WITHOUT_RESTART_DAYS && full !== null) return { id, state: 'norma', title, meaning: 'Windows ruszał niedawno od zera.', change: null }
  if (days < LONG_WITHOUT_RESTART_DAYS) return { id, state: 'fakt', title, meaning: 'Kiedy dokładnie, dziennik Windowsa nie mówi.', change: null }
  return {
    id,
    state: 'uwaga',
    title,
    meaning: 'Od tego czasu Windows tylko się usypiał albo ruszał z zapamiętanego stanu. Część aktualizacji kończy dopiero ponowne uruchomienie.',
    change: 'Wybierz Start, Zasilanie, „Uruchom ponownie”. Samo „Zamknij” przy szybkim uruchamianiu nie wystarcza.'
  }
}

function heatFinding(f: Pick<DiagnosisFacts, 'zones' | 'cards'>): Finding {
  const id = 'temperatura'
  const zones = f.zones ?? []
  const cards = f.cards ?? []
  if (!zones.length && !cards.length) return unknown(id, 'Zwalnianie przez temperaturę: brak danych', 'Ten komputer nie podaje Windowsowi, czy coś zwalnia z powodu ciepła. Wiele komputerów stacjonarnych tego nie robi.')
  const hot = [...cards.filter((c) => c.heat).map((c) => c.name), ...(zones.some((z) => z.heat) ? ['procesor albo płyta główna'] : [])]
  if (hot.length)
    return {
      id,
      state: 'uwaga',
      title: `Teraz zwalnia przez temperaturę: ${hot.join(', ')}`,
      meaning: 'Sprzęt sam zmniejsza szybkość, żeby się nie przegrzać. To stan z chwili odczytu.',
      change: 'Sprawdź, czy wentylatory się kręcą i czy wloty powietrza nie są zakurzone albo zasłonięte.'
    }
  const slowed = cards.filter((c) => c.slowed)
  if (slowed.length)
    return {
      id,
      state: 'fakt',
      title: `Karta mocno teraz zwolniła: ${slowed.map((c) => c.name).join(', ')}`,
      meaning: 'Sprzęt zmniejszył jej szybkość co najmniej o połowę, a powód: nie wiadomo. Mogła to być temperatura, zasilanie albo zwykła zmiana szybkości. Odczytaj jeszcze raz za chwilę.',
      change: null
    }
  const powered = [...cards.filter((c) => c.power).map((c) => c.name), ...(zones.some((z) => z.power) ? ['procesor albo płyta główna'] : [])]
  if (powered.length) return { id, state: 'fakt', title: `Teraz trzyma się limitu mocy: ${powered.join(', ')}`, meaning: 'Pod pełnym obciążeniem to zwykłe. To stan z chwili odczytu.', change: null }
  const limit = Math.min(...zones.map((z) => z.percent))
  if (limit < 100) return { id, state: 'fakt', title: 'Windows ogranicza teraz szybkość', meaning: `Pozwala na ${percent(limit)} pełnej szybkości i nie podał powodu. To stan z chwili odczytu.`, change: null }
  const again = 'Pod obciążeniem może być inaczej: wtedy odczytaj jeszcze raz.'
  // The processor has a brake of its own, which the zones of Windows do not show.
  const processor = 'Czy procesor zwalnia sam, Windows nie podaje.'
  // Only the driver of a card that works says that nothing holds it back.
  const working = cards.filter((c) => !c.idle)
  if (working.length) return { id, state: 'norma', title: `Temperatura nie spowalnia teraz karty graficznej: ${working.map((c) => c.name).join(', ')}`, meaning: `Tak podaje jej sterownik. ${processor} ${again}`, change: null }
  if (zones.length) return { id, state: 'fakt', title: 'Windows nie ogranicza teraz szybkości z powodu temperatury', meaning: `${processor} ${again}`, change: null }
  return { id, state: 'fakt', title: 'Karta graficzna prawie nic teraz nie robi', meaning: `Nie widać więc, czy zwalnia przez temperaturę. ${processor} Odczytaj jeszcze raz w trakcie gry.`, change: null }
}

function displayFindings(f: Pick<DiagnosisFacts, 'displays' | 'batteries'>): Finding[] {
  if (f.displays === null) return [unknown('ekran', 'Monitor: nie wiadomo', 'Nie udało się odczytać ustawień monitora.')]
  return f.displays.map((d, i, all) => displayFinding(d, i, all.length > 1, !!f.batteries?.length))
}

/** `boots`: null rows = the starts could not be read, and `error` says why. */
export function findings(f: DiagnosisFacts, boots: { rows: readonly BootRow[] | null; error: string | null }, now: number): Finding[] {
  const bios: Finding = f.bios
    ? { id: 'bios', state: 'fakt', title: `BIOS z ${f.bios.date.split('-').reverse().join('.')}${f.bios.version ? ` (wersja ${f.bios.version})` : ''}`, meaning: 'To sama data, bez oceny. Czy jest nowszy, wie strona producenta płyty albo laptopa.', change: null }
    : unknown('bios', 'Data BIOS-u: nie wiadomo', 'Komputer jej nie podał.')
  const order = { uwaga: 0, nieznane: 1, norma: 2, fakt: 3 }
  return [diskFinding(f.systemDisk), ...displayFindings(f), ...memoryFindings(f.memory), powerFinding(f), heatFinding(f), restartFinding(boots, now), bios].sort((a, b) => order[a.state] - order[b.state])
}

// ------------------------------------------------------------------ what delayed the start

export interface DelayGroup {
  key: string
  name: string
  kind: DelayRow['kind']
  path: string | null
  count: number
  /** The longest and the newest delay. */
  mostMs: number | null
  last: number
}

export const PHASES = ['start', 'zamykanie', 'wybudzanie', 'usypianie'] as const

/**
 * What delayed one phase, the most time first. The same file is one culprit whatever its name in the log; only a driver may
 * serve several devices, and its name says which of them was slow.
 */
export function delayGroups(rows: readonly DelayRow[], phase: DelayRow['phase']): DelayGroup[] {
  const all = new Map<string, DelayGroup>()
  for (const r of rows) {
    if (r.phase !== phase) continue
    const key = `${r.kind} ${(r.path ?? r.name).toLowerCase()}${r.kind === 'sterownik' ? ` ${r.name.toLowerCase()}` : ''}`
    const g = all.get(key)
    if (!g) all.set(key, { key, name: r.name, kind: r.kind, path: r.path, count: 1, mostMs: r.extraMs, last: r.at })
    else {
      g.count++
      g.last = Math.max(g.last, r.at)
      g.mostMs = r.extraMs === null ? g.mostMs : Math.max(g.mostMs ?? 0, r.extraMs)
    }
  }
  return [...all.values()].sort((a, b) => (b.mostMs ?? 0) - (a.mostMs ?? 0) || b.last - a.last)
}

/** Two logs write the time of one start at slightly different moments. */
const SAME_START_MS = 3 * 60_000

/** What Windows blames for the start at `at`, the longest delay first. */
export const blamedFor = (rows: readonly DelayRow[], at: number): DelayRow[] => rows.filter((r) => r.phase === 'start' && Math.abs(r.at - at) <= SAME_START_MS).sort((a, b) => (b.extraMs ?? 0) - (a.extraMs ?? 0))

export const secondsWords = (ms: number): string => `${(ms / 1000).toFixed(1).replace('.', ',')}\u00a0s`

// ------------------------------------------------------------------ what crashed

export interface CrashGroup {
  key: string
  program: string
  path: string | null
  crashes: number
  hangs: number
  /** In which file the crashes happened, the most often first. */
  modules: { name: string; count: number }[]
  last: number
}

/** A program that updates itself has a new folder for every version. */
const placeOf = (path: string): string => path.toLowerCase().replace(/\d+(?:\.\d+)+/g, '#')

export function crashGroups(rows: readonly TroubleRow[]): CrashGroup[] {
  const all = new Map<string, CrashGroup>()
  const places = new Map<string, Set<string>>()
  for (const r of rows) {
    if ((r.kind !== 'awaria' && r.kind !== 'zawieszenie') || !r.path) continue
    const name = r.program.toLowerCase()
    places.set(name, (places.get(name) ?? new Set()).add(placeOf(r.path)))
  }
  for (const r of rows) {
    if (r.kind !== 'awaria' && r.kind !== 'zawieszenie') continue
    const name = r.program.toLowerCase()
    const known = places.get(name)
    // An event without a path belongs to the only program of this name; with two of them nobody knows to which.
    const key = r.path ? placeOf(r.path) : known?.size === 1 ? [...known][0]! : name
    const g = all.get(key) ?? { key, program: r.program, path: r.path, crashes: 0, hangs: 0, modules: [], last: 0 }
    all.set(key, g)
    g.last = Math.max(g.last, r.at)
    g.path ??= r.path
    if (r.kind === 'zawieszenie') {
      g.hangs++
      continue
    }
    g.crashes++
    const module = r.module
    if (!module) continue
    const m = g.modules.find((x) => x.name.toLowerCase() === module.toLowerCase())
    if (m) m.count++
    else g.modules.push({ name: module, count: 1 })
  }
  for (const g of all.values()) g.modules.sort((a, b) => b.count - a.count)
  return [...all.values()].sort((a, b) => b.crashes + b.hangs - (a.crashes + a.hangs) || b.last - a.last)
}

const times = (n: number, atLeast = false): string => `${atLeast ? 'co najmniej ' : ''}${n === 1 ? 'raz' : `${formatNumber(n)}\u00a0razy`}`

export function crashWords(g: CrashGroup): string {
  const out: string[] = []
  if (g.crashes) {
    const m = g.modules[0]
    // One crash or all of them in one place need no share.
    const where = !m ? '' : m.count === g.crashes ? `, błąd był w pliku „${shownName(m.name)}”` : `, w tym ${times(m.count)} błąd był w pliku „${shownName(m.name)}”`
    out.push(`Zamknął się nagle ${times(g.crashes)}${where}.`)
  }
  if (g.hangs) out.push(`Przestał odpowiadać ${times(g.hangs)}.`)
  return out.join(' ')
}

export interface TroubleLine {
  id: string
  title: string
  detail: string
  /** Serious enough for „Do zrobienia”. */
  serious: boolean
}

const last = (rows: readonly { at: number }[]): string => formatDateTime(rows.reduce((a, r) => Math.max(a, r.at), 0))
const of = <K extends TroubleRow['kind']>(rows: readonly TroubleRow[], kind: K): Extract<TroubleRow, { kind: K }>[] => rows.filter((r): r is Extract<TroubleRow, { kind: K }> => r.kind === kind)

/** Of a source that was cut: whether it has more events is known only after the limit of their number, not of the time. */
const cutWords = (since: number): string => `od ${formatDateTime(since)}; wcześniejsze zapisy mogły zostać pominięte.`
const countedFrom = (partial: Troubles['partial'], id: TroubleSource): string => {
  const p = partial.find((x) => x.id === id)
  return p ? ` Policzone ${cutWords(p.since)}` : ''
}

/** Everything but programs and disks: sudden ends, the card's driver, the hardware and the memory. */
export function troubleLines(rows: readonly TroubleRow[], partial: Troubles['partial'] = []): TroubleLine[] {
  const out: TroubleLine[] = []
  const many = (id: TroubleSource): boolean => partial.some((p) => p.id === id)
  const since = (id: TroubleSource): string => countedFrom(partial, id)
  const ends = of(rows, 'wylaczenie')
  const blue = ends.filter((r) => r.stopCode)
  if (blue.length) {
    const codes = [...new Set(blue.map((r) => `0x${r.stopCode!.toString(16).toUpperCase()}`))]
    out.push({ id: 'niebieski', title: `Niebieski ekran: ${times(blue.length, many('wylaczenie'))}`, detail: `${plural(codes.length, 'Kod błędu', 'Kody błędów', 'Kody błędów')} Windowsa: ${codes.join(', ')}. Ostatnio przed startem ${last(blue)}.${since('wylaczenie')}`, serious: true })
  }
  const sudden = ends.filter((r) => !r.stopCode)
  if (sudden.length) {
    const pressed = sudden.filter((r) => r.button).length
    const button = pressed ? ` ${pressed === sudden.length ? 'Przytrzymano' : `W tym ${times(pressed)} przytrzymano`} wtedy przycisk zasilania.` : ''
    out.push({
      id: 'wylaczenia',
      title: `Komputer wyłączył się nagle: ${times(sudden.length, many('wylaczenie'))}`,
      detail: `Windows nie wie dlaczego: mogło zabraknąć prądu, komputer mógł się zawiesić albo ktoś go wyłączył.${button} Ostatnio przed startem ${last(sudden)}.${since('wylaczenie')}`,
      serious: false
    })
  }
  const card = of(rows, 'karta')
  if (card.length) {
    const driver = card.find((r) => r.driver)?.driver
    out.push({ id: 'karta', title: `Sterownik karty graficznej przestał odpowiadać: ${times(card.length, many('karta'))}`, detail: `Windows uruchomił go ponownie${driver ? ` (${shownName(driver)})` : ''}. Obraz mógł wtedy zniknąć na chwilę, a gra się zamknąć. Ostatnio ${last(card)}.${since('karta')}`, serious: false })
  }
  const broken = of(rows, 'sprzet').filter((r) => !r.fixed)
  if (broken.length) out.push({ id: 'sprzet', title: `Sprzęt zgłosił poważny błąd: ${times(broken.length, many('sprzet'))}`, detail: `Zgłosił go procesor, pamięć albo płyta główna, a Windows nie potrafi powiedzieć prościej, co to było. Ostatnio ${last(broken)}.${since('sprzet')}`, serious: true })
  const fixed = of(rows, 'sprzet').filter((r) => r.fixed)
  if (fixed.length) out.push({ id: 'sprzet-naprawiony', title: `Sprzęt sam naprawił błąd: ${times(fixed.length, many('sprzet-naprawiony'))}`, detail: `Pojedyncze takie wpisy są niegroźne. Gdy przybywa ich z tygodnia na tydzień, warto to sprawdzić. Ostatnio ${last(fixed)}.${since('sprzet-naprawiony')}`, serious: false })
  const memory = of(rows, 'pamiec')
  if (memory.length) {
    const newest = memory.reduce((a, b) => (b.at > a.at ? b : a))
    const most = newest.programs.map((p) => (p.bytes === null ? shownName(p.name) : `${shownName(p.name)} (${formatSize(p.bytes)})`)).join(', ')
    out.push({ id: 'pamiec', title: `Kończyła się pamięć: ${times(memory.length, many('pamiec'))}`, detail: `Windows zapisał, że zostało mało pamięci razem z plikiem wymiany. Ostatnio ${last(memory)}.${since('pamiec')}${most ? ` Najwięcej zajmowały wtedy: ${most}. Największy program nie musi być powodem.` : ''}`, serious: true })
  }
  return out
}

/** What the programs' own rows do not say: the other sources tell it in their lines. */
export const partialWords = (partial: Troubles['partial']): string[] =>
  partial.flatMap((p) => (p.id === 'awaria' || p.id === 'zawieszenie' ? [`${p.id === 'awaria' ? 'Awarie' : 'Zawieszenia'} programów są policzone ${cutWords(p.since)}`] : []))

/** Said in place of an empty „Awarie”; null = it is not empty, or it could not be read. */
export function quietWords(t: Troubles): string | null {
  if (t.gaps.length || t.rows.some((r) => r.kind !== 'dysk')) return null
  const programs = 'Żaden program się nie zawiesił ani nie zamknął nagle'
  return t.rows.length ? `${programs}. Zapisy o kłopotach dysków są niżej, w części „Dyski w czasie”.` : `${programs}, a sprzęt nie zgłosił błędów.`
}

/** „z ostatnich 30 dni”, or since when the logs reach when that is less. */
export function sinceWords(since: number, now: number): string {
  const days = Math.round((now - since) / DAY)
  return days >= 30 ? 'z ostatnich 30\u00a0dni' : `od ${formatDate(since)}, bo dziennik Windowsa nie sięga dalej`
}

// ------------------------------------------------------------------ the disks over time

const COUNTERS = [
  { id: 'errors', name: 'Błędy odczytu lub zapisu', grew: 'przybyło błędów odczytu lub zapisu' },
  { id: 'moved', name: 'Uszkodzone miejsca zastąpione zapasowymi', grew: 'przybyło uszkodzonych miejsc' },
  { id: 'waiting', name: 'Miejsca, których dysk nie może odczytać', grew: 'przybyło miejsc, których dysk nie może odczytać' },
  { id: 'lost', name: 'Miejsca nie do odczytania w teście dysku', grew: 'przybyło miejsc nie do odczytania' }
] as const satisfies readonly { id: keyof DiskNumbers; name: string; grew: string }[]

export interface DiskLine {
  id: keyof DiskNumbers
  name: string
  /** `earlier` null = there is nothing to compare with. */
  now: string
  earlier: { at: number; value: string } | null
  worse: boolean
}

/** Growth is judged over about a month: what stood still for a year is not getting worse today. */
const TREND_MS = 30 * DAY

type Worse = (now: number, then: number) => boolean

/**
 * With what a counter is compared: the last reading older than a month, or the oldest one when there is none, so nothing that
 * came while the program was not opened is lost. A counter that got better begins anew: a disk may mend an unreadable place,
 * and another one after that is a new fault.
 */
function baseOf(id: keyof DiskNumbers, d: DiskTrend, now: number, worse: Worse): DiskSample | undefined {
  const all = (d.before ?? []).filter((s) => s[id] !== null)
  const month = all.findIndex((s) => now - s.at <= TREND_MS)
  const from = all.slice(month < 0 ? -1 : Math.max(month - 1, 0))
  const last = from.at(-1)
  if (last && worse(last[id]!, d.now[id]!)) return last
  return from.findLast((s, i) => i === 0 || worse(from[i - 1]![id]!, s[id]!))
}

export function diskLines(d: DiskTrend, now: number): DiskLine[] {
  const line = (id: keyof DiskNumbers, name: string, write: (n: number) => string, base: DiskSample | undefined, worse: Worse): DiskLine[] => {
    const today = d.now[id]
    if (today === null) return []
    return [{ id, name, now: write(today), earlier: base ? { at: base.at, value: write(base[id]!) } : null, worse: !!base && worse(today, base[id]!) }]
  }
  const judged = (id: keyof DiskNumbers, name: string, write: (n: number) => string, worse: Worse): DiskLine[] => line(id, name, write, baseOf(id, d, now, worse), worse)
  // Wear and written data only ever grow; that they did is no news, so they are told over the whole history.
  const told = (id: keyof DiskNumbers, name: string, write: (n: number) => string): DiskLine[] => line(id, name, write, d.before?.find((s) => s[id] !== null), () => false)
  return [
    ...COUNTERS.flatMap((c) => judged(c.id, c.name, formatNumber, (today, then) => today > then)),
    ...told('used', 'Zużycie według producenta', percent),
    ...judged('spare', 'Zapas na zużyte komórki', percent, (today, then) => today < then),
    ...told('written', 'Zapisano od nowości', formatSize)
  ]
}

/** „przybyło uszkodzonych miejsc: było 0, jest 8 (od 12.11.2026)”; null = nothing grew. */
export function diskGrowth(d: DiskTrend, now: number): string | null {
  const lines = diskLines(d, now)
  const grown = COUNTERS.flatMap((c) => {
    const line = lines.find((l) => l.id === c.id)
    return line?.worse && line.earlier ? [`${c.grew}: było ${line.earlier.value}, jest ${line.now} (od ${formatDate(line.earlier.at)})`] : []
  })
  return grown.length ? grown.join('; ') : null
}

const NO_HISTORY: Record<NoHistory, string> = {
  pomocnik: 'Liczniki dysku i ich historię odczyta dopiero nowszy pomocnik. Zaktualizujesz go w Ustawieniach.',
  'bez-numeru': 'Dysk nie ma numeru seryjnego, więc nie da się go poznać następnym razem i porównać.',
  cisza: 'Dysk nie odpowiedział na pytanie o numer seryjny, więc nie da się go teraz porównać z wcześniejszymi odczytami.',
  'wspolny-numer': 'Inny dysk podaje ten sam numer seryjny, więc nie da się ich odróżnić i porównać.',
  plik: 'Zapisu z poprzednich odczytów nie da się teraz otworzyć, więc nie ma z czym porównać. Odczytaj ponownie za chwilę.'
}
export const noHistoryWords = (why: NoHistory): string => NO_HISTORY[why]

/** The delays of the disks themselves. The number of a disk belongs to the day of the event; it is told with today's name. */
export function diskEvents(rows: readonly TroubleRow[], names: ReadonlyMap<string, string>, partial: Troubles['partial'] = []): TroubleLine[] {
  const out: TroubleLine[] = []
  const many = (id: TroubleSource): boolean => partial.some((p) => p.id === id)
  const all = of(rows, 'dysk')
  const resets = all.filter((r) => r.what === 'reset')
  if (resets.length) {
    const drivers = [...new Set(resets.map((r) => shownName(r.driver)))]
    out.push({ id: 'reset', title: `Dysk przestał odpowiadać i Windows go zresetował: ${times(resets.length, many('reset'))}`, detail: `Komputer mógł wtedy stanąć na kilka sekund. Dziennik nie mówi, który to dysk, tylko sterownik: ${drivers.join(', ')}. Ostatnio ${last(resets)}.${countedFrom(partial, 'reset')}`, serious: true })
  }
  const byDisk = new Map<number | null, typeof all>()
  for (const r of all) if (r.what === 'powtorka') byDisk.set(r.disk, [...(byDisk.get(r.disk) ?? []), r])
  for (const [disk, mine] of byDisk) {
    const name = disk === null ? undefined : names.get(`dysk:${disk}`)
    const which = disk === null ? 'Dziennik nie mówi, który to dysk.' : `To dysk numer ${disk}${name ? `, dziś „${shownName(name)}”` : ''}.`
    out.push({ id: `powtorka-${disk}`, title: `Windows musiał ponawiać odczyt albo zapis: ${times(mine.length, many('powtorka'))}`, detail: `${which} Ostatnio ${last(mine)}.${countedFrom(partial, 'powtorka')}`, serious: true })
  }
  return out
}

// ------------------------------------------------------------------ the battery

export function batteryWords(b: BatteryFacts): { title: string; lines: string[] } {
  const title = shownName([b.maker, b.name].filter(Boolean).join(' ')) || 'Bateria'
  const amount = (n: number): string => `${(n / 1000).toFixed(1).replace('.', ',')}\u00a0Wh`
  const share = b.full !== null && b.designed !== null ? Math.round((b.full / b.designed) * 100) : null
  const lines: string[] = []
  if (share === null) lines.push('Ile mieści dziś, a ile mieściła nowa: nie wiadomo. Bateria tego nie podała.')
  else if (b.milliwattHours) lines.push(`Pełna mieści dziś ${amount(b.full!)}, a nowa mieściła ${amount(b.designed!)}, czyli ${percent(share)} tego, co na początku.`)
  else lines.push(`Pełna mieści dziś ${percent(share)} tego, co nowa.`)
  lines.push(b.cycles === null ? 'Liczba ładowań: nie wiadomo. Bateria ich nie liczy.' : `Liczba pełnych ładowań: ${formatNumber(b.cycles)}.`)
  return { title, lines }
}

// ------------------------------------------------------------------ „Do zrobienia”

export const BACKUP = 'Zrób kopię ważnych plików.'

/** Only what is serious or takes one click: the rest stays on its page, or the list would never get shorter. */
export function diagnosisTodos(o: { facts: DiagnosisFacts | null; troubles: Troubles | null; disks: DiskTrend[] | null; now: number }): TodoItem[] {
  const base = { group: 'szybkosc' as const, bytes: null, seconds: null, page: 'slow', open: { tab: 'diagnosis' } }
  const out: TodoItem[] = []
  for (const d of o.disks ?? []) {
    const grew = diskGrowth(d, o.now)
    if (grew) out.push({ ...base, id: `dysk-rosnie-${d.id}`, title: `${shownName(d.name)}: stan się pogarsza`, detail: `Od poprzednich odczytów ${grew}. ${BACKUP}` })
  }
  const names = new Map((o.disks ?? []).map((d) => [d.id, d.name]))
  const { rows, partial } = o.troubles ?? { rows: [], partial: [] }
  for (const line of [...diskEvents(rows, names, partial), ...troubleLines(rows, partial)]) if (line.serious) out.push({ ...base, id: `klopot-${line.id}`, title: line.title, detail: line.detail })
  for (const f of o.facts ? [...displayFindings(o.facts), powerFinding(o.facts)] : []) if (f.state === 'uwaga') out.push({ ...base, id: `hamulec-${f.id}`, title: f.title, detail: `${f.meaning} ${f.change ?? ''}`.trim() })
  return out
}
