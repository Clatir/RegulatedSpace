/** What „Co zamula” says in words. Pure: every number comes from a reading, none is estimated here. */
import { formatDateTime, formatDuration, formatNumber, formatSize, counted, plural } from '@shared/format'
import type { Moment, Cause, Culprit } from '@shared/recording'
import { shortcutAllowed } from '@shared/shortcut'
import type { BootRow, ChangeEffect, ProcessRow, Protected, RestSample, ServiceEntry, StartupEntry, SystemFacts } from '@shared/slow'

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

/** Memory fuller than this explains a slow computer by itself. */
const FULL_MEMORY = 0.85

/** Only the facts that explain something; what is not known or is as usual says nothing. */
export function factWords(f: SystemFacts): string[] {
  const out: string[] = []
  const vb = f.virtualBox
  if (vb && vb.running > 0)
    out.push(`${plural(vb.running, 'Działa', 'Działają', 'Działa')} ${counted(vb.running, 'maszyna', 'maszyny', 'maszyn')} VirtualBoxa i ${plural(vb.running, 'trzyma', 'trzymają', 'trzyma')} ${formatSize(vb.memoryBytes)} pamięci.`)
  if (f.memoryTotal > 0 && f.memoryUsed / f.memoryTotal >= FULL_MEMORY) out.push(`Zajęte jest ${formatSize(f.memoryUsed)} z ${formatSize(f.memoryTotal)} pamięci.`)
  if (f.hypervisor) out.push('Włączony jest hipernadzorca Windowsa. Maszyny wirtualne innych programów, na przykład VirtualBoxa, działają wtedy przez niego, zwykle wolniej.')
  if (f.coreIsolation) out.push('Izolacja rdzenia jest włączona. To zabezpieczenie, które może spowalniać gry i maszyny wirtualne.')
  if (f.powerPlan && /oszczędz|power saver/i.test(f.powerPlan)) out.push(`Plan zasilania „${f.powerPlan}” ogranicza szybkość procesora.`)
  if (f.fastStartup) out.push('Włączone jest szybkie uruchamianie, więc po „Zamknij” Windows nie startuje od zera.')
  return out
}

/** The computer's protection is not even offered: the helper refuses it whatever the answer to a warning. */
export const NEVER_SECURITY = 'To część zabezpieczeń komputera. Program nigdy ich nie zmienia.'
export const isSecurity = (e: { protected: Protected | null }): boolean => e.protected?.id === 'zabezpieczenia'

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
export function whereToEnable(what: 'startup' | 'task' | 'service', source?: StartupEntry['source']): string {
  if (what === 'task') return 'Włączysz je w Harmonogramie zadań (taskschd.msc).'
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
