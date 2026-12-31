/** What „Co zamula” says in words. Pure: every number comes from a reading, none is estimated here. */
import { formatDateTime, formatDuration, formatNumber, formatSize, counted, plural, shownName } from '@shared/format'
import type { Moment, Cause, Culprit } from '@shared/recording'
import { shortcutAllowed } from '@shared/shortcut'
import type { AddonEntry, BootRow, ChangeEffect, ProcessRow, Protected, RestSample, ServiceEntry, StartupEntry, SystemFacts, TaskEntry } from '@shared/slow'
import { isOther } from '@shared/slowTodo'
import { hasFileName, type Starter } from '@shared/starters'
import { BALANCED_PLAN, type PowerChoice, type SystemSettings, type WakeDevice } from '@shared/system'

const KIND = { pelny: 'pełny start', szybki: 'szybkie uruchamianie', hibernacja: 'wybudzenie z hibernacji' } as const

/** The newest start of Windows, or „nie wiadomo” and why; an older measurement never stands in for it. */
export function bootWords(boots: readonly BootRow[] | null, error: string | null): string {
  const head = 'Ostatni start Windowsa:'
  if (!boots) return `${head} nie wiadomo. ${error ?? ''}`.trim()
  const last = [...boots].sort((a, b) => b.at - a.at)[0]
  if (!last) return `${head} nie wiadomo. Windows nie ma zapisanego żadnego pomiaru startu.`
  if (last.ms === null) return `${head} nie wiadomo. Windows nie zapisał pomiaru startu z ${formatDateTime(last.at)}.`
  return `${head} ${formatDuration(last.ms)} (${last.kind ? `${KIND[last.kind]}, ` : ''}${formatDateTime(last.at)}).`
}

/** Beside the buttons that wait. The second also when Windows refused: the list says what is there now. */
export function changingWords(changing: { name: string | null; done: boolean } | null): string {
  const name = changing?.name ? `: „${shownName(changing.name)}”` : ''
  return `${changing?.done ? 'Sprawdzam stan po zmianie' : 'Trwa zmiana'}${name}.`
}

/** Of a part of a page that could not be read again; null = what is on view is the newest. */
export const staleWords = (of: { data: unknown; error: string | null; readAt?: number }): string | null => (of.data && of.error ? `Nie udało się odświeżyć. ${of.error} Widzisz stan z ${formatDateTime(of.readAt ?? null)}.` : null)

/** Memory fuller than this explains a slow computer by itself. */
const FULL_MEMORY = 0.85

/** Only the facts that explain something. The power plan is told by its finding, which knows it by more than its name. */
export function factWords(f: SystemFacts): string[] {
  const out: string[] = []
  const vb = f.virtualBox
  if (vb && vb.running > 0)
    out.push(`${plural(vb.running, 'Działa', 'Działają', 'Działa')} ${counted(vb.running, 'maszyna', 'maszyny', 'maszyn')} VirtualBoxa i ${plural(vb.running, 'trzyma', 'trzymają', 'trzyma')} ${formatSize(vb.memoryBytes)} pamięci.`)
  if (f.memoryTotal > 0 && f.memoryUsed / f.memoryTotal >= FULL_MEMORY) out.push(`Zajęte jest ${formatSize(f.memoryUsed)} z ${formatSize(f.memoryTotal)} pamięci.`)
  if (f.hypervisor) out.push('Włączony jest hipernadzorca Windowsa. Maszyny wirtualne innych programów, na przykład VirtualBoxa, działają wtedy przez niego, zwykle wolniej.')
  if (f.coreIsolation) out.push('Izolacja rdzenia jest włączona. To zabezpieczenie, które może spowalniać gry i maszyny wirtualne.')
  if (f.fastStartup) out.push('Włączone jest szybkie uruchamianie, więc po „Zamknij” Windows nie startuje od zera.')
  return out
}

/** What Windows did not say of the same, so that silence does not pass for „off”. */
export function unknownFacts(f: SystemFacts): string | null {
  const what = [f.hypervisor === null && 'hipernadzorca', f.coreIsolation === null && 'izolacja rdzenia', f.fastStartup === null && 'szybkie uruchamianie'].filter((w): w is string => !!w)
  return what.length ? `Nie wiadomo, czy działa ${what.length > 1 ? `${what.slice(0, -1).join(', ')} i ${what.at(-1)}` : what[0]}: Windows tego nie podał.` : null
}

/** The computer's protection is not even offered: the helper refuses it whatever the answer to a warning. */
export const NEVER_SECURITY = 'To część zabezpieczeń komputera. Program nigdy ich nie zmienia.'
/** Why nothing at all is offered for a thing: it is the computer's protection, or nobody knows that it is not. */
export function untouchable({ protected: p }: { protected: Protected | null }): string | null {
  return p?.id === 'zabezpieczenia' ? NEVER_SECURITY : p?.id === 'nie-wiadomo' ? p.warning : null
}
/**
 * What is known of the program of a process, against everything but „Zakończ”: where this account could not read the file,
 * only the service may still find out what it is, and it is asked only to end the process.
 */
export const guardOf = (row: ProcessRow): Protected | null =>
  row.protected ?? (row.unread ? { id: 'nie-wiadomo', warning: 'Nie udało się odczytać pliku tego programu, więc nie wiadomo, czy to zabezpieczenia komputera.' } : null)
/** „chroniony” only where it is known. */
export const guardTag = (e: { protected: Protected | null }, word: string): string | false => (!e.protected ? false : e.protected.id === 'nie-wiadomo' ? 'plik nieodczytany' : word)

/** `known`: whether the list of this program's changes could be read. */
export function startupState(e: StartupEntry, known = true): string {
  if (e.changeTrouble) return 'zmieniony, wymaga uwagi'
  if (e.delayMinutes !== null && e.changeId) return `opóźniony o ${e.delayMinutes}\u00a0min`
  if (e.source?.startsWith('once-')) return 'raz, przy następnym logowaniu'
  if (e.enabled) return 'włączony'
  return e.changeId ? 'wyłączony przez RegulatedSpace' : known ? 'wyłączony poza programem' : 'wyłączony, nie wiadomo przez kogo'
}

/** An entry that is off while the changes of this program are out of sight: switched on elsewhere it might start twice. */
export const unknownWho = (why: string): string => `Nie wiadomo, kto to wyłączył. ${why} Jeśli RegulatedSpace, najpierw przywróć pomocnika w Ustawieniach, a potem użyj tu „Cofnij”.`

/** Where to switch on what was switched off outside this program (the program only switches on what it switched off). */
export function whereToEnable(what: 'startup' | 'task' | 'service' | 'addon', source?: StartupEntry['source']): string {
  if (what === 'task') return 'Włączysz je w Harmonogramie zadań (taskschd.msc).'
  if (what === 'addon') return 'Ten dodatek wyłączono poza programem. Włączysz go tym samym narzędziem, którym go wyłączono.'
  if (what === 'service') return 'Włączysz ją w programie „Usługi” (services.msc).'
  if (source === 'store') return 'Włączysz go w Ustawieniach Windowsa: Aplikacje, potem Autostart.'
  return 'Włączysz go w Menedżerze zadań, na karcie „Aplikacje autostartu”.'
}

const SOURCE: Record<StartupEntry['source'], string> = {
  'run-user': 'Twój autostart w rejestrze',
  'run-machine': 'autostart wszystkich kont w rejestrze',
  'run-machine-32': 'autostart wszystkich kont w rejestrze (programy 32-bitowe)',
  'folder-user': 'Twój folder Autostart',
  'folder-common': 'folder Autostart wszystkich kont',
  store: 'aplikacja ze Sklepu',
  'once-user': 'jednorazowo przy następnym logowaniu',
  'once-machine': 'jednorazowo przy następnym logowaniu, dla wszystkich kont',
  'once-machine-32': 'jednorazowo przy następnym logowaniu, dla wszystkich kont (programy 32-bitowe)',
  'policy-user': 'zasady Windowsa dla Twojego konta',
  'policy-machine': 'zasady Windowsa dla wszystkich kont',
  'logon-shell-user': 'pulpit Twojego konta (wpis Winlogon)',
  'logon-shell': 'pulpit wszystkich kont (wpis Winlogon)',
  'logon-init': 'początek logowania (wpis Winlogon)'
}
export const sourceWords = (source: StartupEntry['source']): string => SOURCE[source]

/** Why this program leaves an entry of the rarer places alone. */
export function otherWords(source: StartupEntry['source']): string {
  if (source.startsWith('once-')) return 'Uruchomi się raz i sam zniknie z listy. Zwykle kończy instalację albo aktualizację, więc program go nie zmienia.'
  if (source.startsWith('policy-')) return 'Ustawiły to zasady Windowsa, zwykle administrator albo inny program. Tutaj tego nie zmienisz.'
  return 'Windows uruchamia to przy każdym logowaniu zamiast swojego zwykłego programu albo obok niego. Zwykle nic tu nie ma, więc sprawdź, skąd się wzięło. Tutaj tego nie zmienisz.'
}

/** Of a host of services, which services it is running: its own name is the same for all of them. */
export function belowProcess(r: Pick<ProcessRow, 'program' | 'services'>): string {
  if (r.services === null) return `usługi: nie wiadomo jakie${r.program ? ` · ${r.program}` : ''}`
  if (r.services.length) return `${plural(r.services.length, 'usługa', 'usługi', 'usługi')}: ${r.services.join(', ')}`
  return r.program ?? 'nie wiadomo, z którego pliku'
}

export function serviceStartWords(s: Pick<ServiceEntry, 'start' | 'triggered'>): string {
  const base = { auto: 'od razu', delayed: 'z opóźnieniem', manual: 'na żądanie', disabled: 'wyłączona' }[s.start]
  return s.triggered && s.start !== 'disabled' ? `${base}, także na sygnał` : base
}

/** Each browser's own page of add-ons, which opens only from the browser itself when it takes no address from outside. */
export const ADDON_PAGE: Record<Exclude<AddonEntry['where'], 'eksplorator'>, { name: string; in: string; address: string }> = {
  chrome: { name: 'Chrome', in: 'Chrome', address: 'chrome://extensions' },
  edge: { name: 'Edge', in: 'Edge', address: 'edge://extensions' },
  firefox: { name: 'Firefox', in: 'Firefoksie', address: 'about:addons' }
}
export const ADDON_WHEN = 'Zmiana działa od ponownego uruchomienia Eksploratora albo od następnego logowania.'

/** Our own tasks behind „Opóźnij”. */
const OURS = '\\RegulatedSpace\\'

/** Why a thing that starts a program cannot be switched off here, null when it can. */
export function switchBlock({ kind, entry }: Pick<Starter, 'kind' | 'entry'>): string | null {
  if (kind === 'service') {
    const s = entry as ServiceEntry
    if (s.changeable === 'nie') return s.why ?? 'Tej usługi program nie zmienia.'
    if (s.only) return 'To usługa Windowsa. Da się tylko zmienić to, kiedy rusza, w zakładce „Usługi”.'
  }
  if (kind === 'startup' && isOther(entry as StartupEntry)) return otherWords((entry as StartupEntry).source)
  const never = untouchable(entry)
  if (never) return never
  if (kind === 'task') {
    const t = entry as TaskEntry
    if (t.path.startsWith(OURS)) return 'To opóźniony start, który ustawił RegulatedSpace. Cofniesz go w zakładce „Zmiany”.'
    if (t.microsoft) return 'To zadanie Windowsa. Program go nie zmienia.'
  }
  return entry.changeId ? 'RegulatedSpace już to zmienił. Żeby to wyłączyć, najpierw cofnij tę zmianę w zakładce „Zmiany”.' : null
}

const STARTER = { startup: 'autostart', task: 'zadanie', service: 'usługa' } as const
export const starterKind = (kind: Starter['kind']): string => STARTER[kind].replace(/^./, (c) => c.toUpperCase())

/** „autostart „Gra” (opóźniony o 3 min)” */
function starterWords({ kind, entry }: Starter): string {
  const more = kind === 'startup' && entry.delayMinutes !== null ? ` (opóźniony o ${entry.delayMinutes}\u00a0min)` : kind === 'service' && entry.start === 'manual' ? ' (na żądanie)' : ''
  return `${STARTER[kind]} „${entry.name}”${more}`
}
/** The rest is counted: the window with the list has them all. */
const MOST_STARTERS = 3
const listWords = (all: readonly Starter[]): string => all.slice(0, MOST_STARTERS).map(starterWords).join(', ') + (all.length > MOST_STARTERS ? ` i jeszcze ${all.length - MOST_STARTERS}` : '')

/** Gaps beyond these are counted: each tab has its own above its list. */
const MOST_GAPS = 2

/** What of the three lists is missing, null = they are whole. A list with a gap may lack the very entry that matters. */
export function unreadWords(lists: readonly { data: { gaps: readonly string[] } | null; error: string | null }[]): string | null {
  const all = [...new Set(lists.flatMap((l) => (l.error ? [l.error] : (l.data?.gaps ?? []))))]
  const more = all.length - MOST_GAPS
  return all.slice(0, MOST_GAPS).join(' ') + (more > 0 ? ` Takich braków jest jeszcze ${more}: są nad listami „Autostart”, „Zadania” i „Usługi”.` : '') || null
}

/** What starts a program. `unread`: what of the three lists could not be read, and why. */
export function startersWords(program: string | null, starters: readonly Starter[], unread: string | null): string {
  const sure = starters.filter((s) => s.how === 'plik')
  const maybe = starters.filter((s) => s.how !== 'plik')
  const out: string[] = []
  if (sure.length) out.push(`Uruchamia go: ${listWords(sure)}.`)
  if (maybe.length) out.push(`${sure.length ? 'Może go też' : 'Może go'} uruchamiać: ${listWords(maybe)}.`)
  if (unread) out.push(starters.length ? `To może nie być wszystko. ${unread}` : `Nie wiadomo, co go uruchamia. ${unread}`)
  else if (!starters.length) out.push(program ? 'Nie znaleziono wpisu autostartu, zadania ani usługi, które by go uruchamiały. Mógł ruszyć od Ciebie, z Windowsem albo od innego programu.' : 'Nie wiadomo, z którego pliku działa, więc nie wiadomo też, co go uruchamia.')
  return out.join(' ')
}

export const changeableWords = (c: ServiceEntry['changeable']): string => ({ tak: 'można', zgoda: 'za zgodą Windowsa', nie: 'nie' })[c]

const percent = (n: number): string => `${formatNumber(Math.round(n))}%`

const resting = (r: RestSample): string => `procesor ${percent(r.cpuPercent)}, pamięć ${formatSize(r.memoryUsed)}`

/** Before and after a change, and whether that says anything (D17). No share of improvement is ever given. */
export function effectWords({ boot, bootError, before, after }: ChangeEffect): string[] {
  const out: string[] = []
  const count = { before: boot.before?.count ?? 0, after: boot.after?.count ?? 0 }
  const side = (x: { ms: number; count: number }) => `${formatDuration(x.ms)} (liczba startów: ${x.count})`
  if (bootError) out.push(`Nie wiadomo, czy to pomogło, bo nie udało się odczytać czasu startów. ${bootError}`)
  else if (boot.verdict === 'za-malo' || !boot.before || !boot.after || !boot.kind) {
    const so = boot.kind
      ? `Zmierzone starty (${KIND[boot.kind]}) przed zmianą: ${count.before}, po zmianie: ${count.after}. Do porównania potrzeba po 2 z każdej strony.`
      : 'Windows nie zmierzył dotąd startów, które można porównać.'
    out.push(`Jeszcze nie wiadomo, czy to pomogło. ${so}`)
  } else {
    const verdict = { lepiej: 'Po zmianie Windows startuje szybciej.', gorzej: 'Po zmianie Windows startuje wolniej.', 'bez-zmian': 'Różnica mieści się w zwykłym rozrzucie startów, więc nie widać, żeby zmiana coś dała.' }[boot.verdict]
    out.push(`Start Windowsa (${KIND[boot.kind]}): przed zmianą ${side(boot.before)}, po zmianie ${side(boot.after)}. ${verdict}`)
  }
  if (boot.together.length) out.push(`Między tymi samymi startami zaszły też inne zmiany (${boot.together.length}), więc wynik należy do wszystkich razem.`)

  const noisy = before?.disturbed ? { when: 'przed zmianą', by: before.disturbed } : after?.disturbed ? { when: 'po zmianie', by: after.disturbed } : null
  if (noisy) out.push(`Pomiar w spoczynku ${noisy.when} zakłócił program ${noisy.by}, więc niczego nie dowodzi.`)
  else if (before && after) out.push(`W spoczynku przed zmianą: ${resting(before)}. Po zmianie: ${resting(after)}.`)
  else if (before) out.push(`W spoczynku przed zmianą: ${resting(before)}. Pomiaru po zmianie jeszcze nie ma: powstaje, gdy program jest otwarty co najmniej 10 minut po następnym starcie Windowsa.`)
  else out.push('Pomiaru w spoczynku nie ma, więc o procesorze i pamięci nic nie wiadomo.')
  return out
}

/** How much a recording holds: the ring is two minutes long, but starts empty. */
export const spanWords = (seconds: number): string => (seconds >= 115 ? 'ostatnie 2 minuty' : `ostatnie ${counted(seconds, 'sekundę', 'sekundy', 'sekund')}`)

export const CAUSE: Record<Cause, string> = { procesor: 'procesor', pamiec: 'pamięć', dysk: 'dysk', karta: 'karta graficzna', sterowniki: 'sterowniki', zatrzymanie: 'zatrzymanie komputera' }

export interface MomentText {
  cause: string
  when: string
  text: string
  culprit: string
  also: string | null
}

const UNIT: Record<Cause, (n: number) => string> = {
  procesor: (n) => `${percent(n)} procesora`,
  zatrzymanie: (n) => `${percent(n)} procesora`,
  karta: (n) => `${percent(n)} karty`,
  pamiec: (n) => `${formatNumber(Math.round(n))} stron na sekundę`,
  dysk: (n) => `odczyt i zapis ${formatSize(n)}/s`,
  sterowniki: percent
}
const usual: Record<Cause, (n: number) => string> = {
  procesor: percent,
  zatrzymanie: percent,
  karta: percent,
  pamiec: (n) => formatNumber(Math.round(n)),
  dysk: (n) => `${formatSize(n)}/s`,
  sterowniki: percent
}

function limitWords(m: Moment): string {
  const value = formatNumber(Math.round(m.value))
  const normal = formatNumber(Math.round(m.usual))
  switch (m.cause) {
    case 'procesor':
      return `Procesor był zajęty w ${value}% (zwykle w tym nagraniu ${normal}%).`
    case 'pamiec':
      return `Brakowało pamięci: Windows doczytywał z dysku ${value} stron na sekundę (zwykle ${normal}).`
    case 'dysk':
      return `Dysk ${m.device ?? ''} odpowiadał po ${value}\u00a0ms (zwykle po ${normal}\u00a0ms).`
    case 'karta':
      return `Karta graficzna${m.device ? ` ${m.device}` : ''} była zajęta w ${value}% (zwykle ${normal}%).`
    case 'sterowniki':
      return `Sterowniki zabierały ${value}% czasu jednego rdzenia procesora (zwykle ${normal}%).`
    case 'zatrzymanie':
      return `Komputer stanął: nawet nagranie spóźniło się z odczytem o ${value}\u00a0ms, a nic innego nie było u granicy.`
  }
}

export function momentWords(m: Moment, markedAt: number): MomentText {
  const from = Math.max(0, Math.round((markedAt - m.from) / 1000))
  const to = Math.max(0, Math.round((markedAt - m.to) / 1000))
  const one = (c: Culprit) => `${c.name}, ${UNIT[m.cause](c.value)} (zwykle ${usual[m.cause](c.usual)})`
  const culprit = m.culprits.length
    ? `${m.culprits.length === 1 ? 'Winny' : 'Winni'}: ${m.culprits.map(one).join('; ')}.`
    : m.cause === 'sterowniki'
      ? 'Nagranie nie mówi, który to sterownik.'
      : 'Żaden program nie wyróżniał się na tle reszty nagrania.'
  return {
    cause: CAUSE[m.cause].replace(/^./, (c) => c.toUpperCase()),
    when: to === 0 ? `od ${from}\u00a0s przed zachowaniem do samego końca` : `od ${from} do ${to}\u00a0s przed zachowaniem`,
    text: limitWords(m),
    culprit,
    also: m.also.length ? `W tej samej chwili u granicy były też: ${m.also.map((c) => CAUSE[c]).join(', ')}.` : null
  }
}

/** A program a recording blames, and every process of it that was blamed. */
export interface Blamed {
  name: string
  /** Null = the recording does not say. */
  program: string | null
  seen: { pid: number; born?: string }[]
}

/** Two files of one name are two programs. */
export const blamedKey = (c: Blamed): string => `${c.name} ${c.program?.toLowerCase() ?? ''}`

/** Every program the moments blame, once. */
export function culpritsOf(moments: readonly Moment[]): Blamed[] {
  const out = new Map<string, Blamed>()
  for (const { pid, name, born, program = null } of moments.flatMap((m) => m.culprits)) {
    const one: Blamed = { name, program, seen: [] }
    const known = out.get(blamedKey(one)) ?? one
    if (!known.seen.some((s) => s.pid === pid && s.born === born)) known.seen.push({ pid, ...(born && { born }) })
    out.set(blamedKey(one), known)
  }
  return [...out.values()]
}

/**
 * The culprit among what runs now. Only the very process the recording saw is `sure`: its number, its time of birth where
 * the recording has it, and its file. Another one of that name may belong to another program, so the only one is but a
 * guess to be said as such, and of several nobody knows which (`others`).
 */
export function culpritNow(c: Blamed, rows: readonly ProcessRow[]): { row: ProcessRow | null; sure: boolean; others: number } {
  const named = rows.filter((r) => (c.program && r.program ? r.program.toLowerCase() === c.program.toLowerCase() : hasFileName(r, c.name)))
  const seen = c.seen.map((s) => named.find((r) => r.pid === s.pid && (s.born === undefined || r.born === s.born))).find(Boolean)
  if (seen) return { row: seen, sure: true, others: 0 }
  return named.length === 1 ? { row: named[0]!, sure: false, others: 0 } : { row: null, sure: false, others: named.length }
}

/** Why a pressed shortcut cannot be the recording's one, null when it can. */
export function shortcutRefusal(text: string): string | null {
  if (shortcutAllowed(text)) return null
  const parts = text.split('+')
  const key = parts.pop()!
  if (parts.includes('Ctrl') && parts.includes('Alt')) return 'Ctrl i Alt razem to AltGr: z literą piszą polskie znaki, na przykład „ą”.'
  if (parts.length === 1 && parts[0] === 'Alt' && key === 'F4') return 'Alt+F4 zamyka program, w którym jesteś.'
  if (parts.length === 1 && parts[0] === 'Shift') return 'Sam Shift z klawiszem to za mało, gry go używają.'
  return 'Pojedynczy klawisz i pojedynczy modyfikator z literą zabierają gry i programy. Potrzebne są dwa z Ctrl, Alt, Shift i trzeci klawisz, albo Ctrl lub Alt z klawiszem F.'
}

// ------------------------------------------------------------------ Windows' own settings (D54)

export const MODE: Record<PowerChoice, string> = { oszczedny: 'Oszczędny', zrownowazony: 'Zrównoważony', wydajny: 'Wydajny' }
export const MODE_EFFECT: Record<PowerChoice, string> = {
  oszczedny: 'Komputer bierze mniej prądu i zwykle pracuje ciszej, ale programy działają wolniej. Na baterii działa dłużej.',
  zrownowazony: 'Windows dobiera szybkość do tego, co robisz.',
  wydajny: 'Programy dostają więcej mocy. Komputer bierze więcej prądu i mocniej się grzeje, a na baterii działa krócej.'
}

const HIGH_PLAN = '8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c'
const SAVER_PLAN = 'a1841308-3541-4fab-bc81-f71556f20b4a'
/** The plans Windows brings are known; of one made by somebody else only its name is. */
export const planEffect = (id: string): string =>
  id === BALANCED_PLAN
    ? 'Procesor przyspiesza, gdy jest praca, i zwalnia, gdy jej nie ma. Tylko z tym planem działa tryb zasilania.'
    : id === HIGH_PLAN
      ? 'Procesor rzadziej zwalnia. Komputer bierze więcej prądu i mocniej się grzeje, a na baterii działa krócej.'
      : id === SAVER_PLAN
        ? 'Procesor zwalnia, żeby brać mniej prądu, więc programy działają wolniej.'
        : 'To plan producenta komputera albo utworzony ręcznie. Co zmienia, pokazują opcje zasilania w Panelu sterowania.'

/** Why there is no mode to choose. */
export function noModeWords({ plans }: Pick<SystemSettings, 'plans'>): string {
  const active = plans?.find((p) => p.active)
  if (!active || active.id === BALANCED_PLAN) return 'Ten Windows nie ma trybu zasilania, który program umie zmienić.'
  const balanced = plans!.find((p) => p.id === BALANCED_PLAN)
  return balanced ? `Tryb zasilania działa tylko z planem „${balanced.name}”. Najpierw włącz ten plan.` : `Tryb zasilania nie działa z planem „${active.name}”.`
}

/** Windows keeps two modes, and only the one in use is changed. */
export const otherModeWords = ({ source, other }: NonNullable<SystemSettings['mode']>): string | null =>
  source && `Komputer działa teraz ${source === 'prad' ? 'z prądu, więc zmienisz tryb dla prądu' : 'z baterii, więc zmienisz tryb dla baterii'}.${other ? ` Tryb dla ${source === 'prad' ? 'baterii' : 'prądu'} zostaje: ${MODE[other].toLowerCase()}.` : ''}`

export const refreshEffect = (now: number, to: number): string => (to > now ? 'Ruch na ekranie będzie płynniejszy. Karta graficzna ma wtedy więcej pracy, a laptop na baterii działa krócej.' : 'Ruch na ekranie będzie mniej płynny, a karta graficzna będzie miała mniej pracy.')

/** The question before hibernation is switched off (contract: the size of the file and the fast startup are told first). */
export function hibernationLoss({ fileBytes, fastStart, file: kind }: NonNullable<SystemSettings['hibernation']>): string {
  const file = fileBytes === null ? 'Z dysku zniknie plik hiberfil.sys; ile zajmuje, nie wiadomo.' : `Z dysku zniknie plik hiberfil.sys i zwolni się ${formatSize(fileBytes)}.`
  const start = fastStart === false ? 'Szybkie uruchamianie Windowsa jest już wyłączone.' : `Zniknie też szybkie uruchamianie${fastStart ? '' : ', jeśli jest włączone'}: po „Zamknij” Windows będzie startował od zera, zwykle dłużej.`
  const rest =
    kind === 'maly'
      ? 'Samej hibernacji i tak nie ma: ten plik jest mały i służy tylko do szybkiego uruchamiania.'
      : kind === 'pelny'
        ? 'Komputera nie da się też wtedy hibernować, czyli wyłączyć z otwartymi programami.'
        : 'Jeśli komputer da się teraz hibernować, czyli wyłączyć z otwartymi programami, to też zniknie.'
  return `${file} ${start} ${rest}`
}

export interface NamedDevice extends WakeDevice {
  /** With what tells it apart from the others. */
  label: string
  /** Another one has the same name: its number in Windows is worth showing. */
  twin: boolean
}

/** Two devices of one name are two devices: each gets a number of its own. */
export function namedDevices(devices: readonly WakeDevice[]): NamedDevice[] {
  const full = (d: WakeDevice): string => shownName(d.model && d.model !== d.name ? `${d.name} (${d.model})` : d.name)
  const all = devices.map(full)
  return devices.map((d, i) => {
    const same = all.flatMap((name, j) => (name === all[i] ? [j] : []))
    return { ...d, label: same.length > 1 ? `${all[i]}, ${same.indexOf(i) + 1} z ${same.length}` : all[i]!, twin: same.length > 1 }
  })
}
