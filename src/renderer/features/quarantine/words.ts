/** Words, order and sums of the page „Kwarantanna”. */
import { type BinProgress, type BinTotals, UNKNOWN as LOST, type Waiting } from '@shared/bin'
import { counted, formatNumber, formatSize, plural, UNKNOWN } from '@shared/format'
import { QUARANTINE_DAYS, type JournalEntry, type PutResult, type QuarantineItem } from '@shared/quarantine'
import { matches, ordered, type By, type Order } from '../../lib/lists'

const DAY = 24 * 60 * 60_000
export const NOT_APPLICABLE = 'nie dotyczy'

const deadline = (i: QuarantineItem): number => i.movedAt + QUARANTINE_DAYS * DAY

/** `expired` is the service's word; the count of days is only for what it has not called ready yet. */
export function leftWords(item: QuarantineItem, now: number): string {
  if (item.expired) return 'gotowe do usunięcia'
  const days = Math.min(QUARANTINE_DAYS, Math.max(1, Math.ceil((deadline(item) - now) / DAY)))
  return `${plural(days, 'został', 'zostały', 'zostało')} ${counted(days, 'dzień', 'dni', 'dni')}`
}

export const BIN_COLUMNS: Readonly<Record<string, By<QuarantineItem>>> = {
  path: { by: (r) => r.path },
  when: { by: (r) => r.movedAt, desc: true },
  bytes: { by: (r) => r.bytes, desc: true },
  // What is ready comes before everything that is not, and in both the longest waiting first.
  left: { by: (r) => (r.expired ? r.movedAt - Number.MAX_SAFE_INTEGER / 2 : r.movedAt) }
}
/** What is ready on top, the longest waiting first; then what ends soonest. */
export const BIN_ORDER: Order = { key: 'left', desc: false }
export const sortQuarantine = (items: readonly QuarantineItem[], order: Order = BIN_ORDER): QuarantineItem[] => ordered(items, order, BIN_COLUMNS)
/** By where it was and by what it is there for. */
export const findInQuarantine = (items: readonly QuarantineItem[], search: string): readonly QuarantineItem[] => (search.trim() ? items.filter((r) => matches(`${r.path} ${r.reason}`, search)) : items)

export const totalsOf = (items: readonly BinTotals[]): BinTotals => items.reduce((a, i) => ({ files: a.files + i.files, bytes: a.bytes + i.bytes }), { files: 0, bytes: 0 })

/** What the sizes promise; null = all of it comes back, and there is nothing to add. */
export function returnWords(items: readonly Waiting[]): string | null {
  const unsure = items.filter((i) => i.shared)
  if (!unsure.length) return null
  if (unsure.length === items.length) return 'Są tu pliki, które mają też inne nazwy, więc nie wiadomo, ile miejsca wróci.'
  const sure = totalsOf(items.filter((i) => !i.shared))
  return `Wróci ${formatSize(sure.bytes)}. Reszta to ${counted(unsure.length, 'pozycja', 'pozycje', 'pozycji')}, ${formatSize(totalsOf(unsure).bytes)}: tam są pliki, które mają też inne nazwy, więc nie wiadomo, ile miejsca wróci.`
}
/** What „Opróżnij kwarantannę” takes along though nothing on the page invites to it; null = nothing of the kind. `shown`: rows on view. */
export function emptyNote(items: readonly QuarantineItem[], shown: number): string | null {
  const early = items.filter((i) => !i.expired)
  const covered = items.length - shown
  const others = items.filter((i) => i.foreign === 'obca').length
  const whose = items.filter((i) => i.foreign && i.foreign !== 'obca').length
  const out = [
    others > 0 && `Przeniesione na innym komputerze albo przez kogoś innego: ${counted(others, 'pozycja', 'pozycje', 'pozycji')}.`,
    whose > 0 && `Nie wiadomo, kto przeniósł: ${counted(whose, 'pozycja', 'pozycje', 'pozycji')}.`,
    early.length > 0 && `Od przeniesienia nie minęło jeszcze ${QUARANTINE_DAYS} dni: ${counted(early.length, 'pozycja', 'pozycje', 'pozycji')}, ${formatSize(totalsOf(early).bytes)}.`,
    covered > 0 && `Zniknie też to, co zasłania szukanie: ${counted(covered, 'pozycja', 'pozycje', 'pozycji')}.`
  ].filter(Boolean)
  return out.length ? out.join(' ') : null
}
/** The same of one thing, beside its path: the words of the question on the disk page. */
export const sharedNote = (i: Pick<Waiting, 'shared'> & { dir?: boolean }): string | undefined =>
  !i.shared ? undefined : i.dir ? 'Część plików ma inne nazwy poza tym folderem: ich miejsce nie wróci, dopóki one zostają.' : 'Ta sama treść ma inne nazwy: miejsce nie wróci, dopóki one zostają.'

/** Whose hand brought it there, when it was not this computer's. */
export const foreignNote = (i: Pick<QuarantineItem, 'foreign'>): string | undefined => (i.foreign === 'obca' ? 'przeniesiona na innym komputerze albo przez kogoś innego' : i.foreign ? 'nie wiadomo, kto ją tu przeniósł' : undefined)

/** `note`: the server of a network disk may have put it in a bin of its own, so „trwale” would promise too much. */
export const goneWord = (note?: string): string => (note ? 'Usunięto' : 'Usunięto trwale')

/** The service asks about the disks of this computer and the agent about the network ones, so both kinds at once are two questions. */
export const consentWords = (near: boolean, far: boolean): string =>
  near && far ? 'Windows zapyta o zgodę dwa razy: raz o dysk sieciowy i raz o dyski tego komputera. „Nie” w którymkolwiek oknie zostawia wszystko.' : 'Windows zapyta o zgodę.'
/** Beside every „Usuń trwale” that goes past the quarantine. */
export const forGoodNote = (near: boolean, far: boolean): string => `„Usuń trwale” omija kwarantannę i nie da się tego cofnąć. ${consentWords(near, far)}`
export const FOR_GOOD_NOTE = forGoodNote(true, false)

/** No window says where a thing lies when nobody knows it, nor that it did not go: [the rest, those]. */
export const apartFromLost = (all: readonly PutResult[]): [PutResult[], PutResult[]] => [all.filter((r) => r.code !== LOST), all.filter((r) => r.code === LOST)]
/** Of `n` things of which nobody knows whether they have been moved, or removed from the quarantine. */
export const lostWords = (n: number): string => `Nie wiadomo, gdzie to leży: ${counted(n, 'pozycja', 'pozycje', 'pozycji')}.`
/** The title of a window that has nothing else to tell. */
export const LOST_TITLE = 'Sprawdź, gdzie to teraz leży'
/** Why a thing stayed, with the program that holds it: the same on every screen that says it. */
export const refusal = (r: PutResult, otherwise = 'Nie udało się przenieść.'): string => `${r.error ?? otherwise}${r.detail ? ` Trzyma to program: ${r.detail}.` : ''}`

const DOING: Record<BinProgress['what'], string> = {
  przeniesienie: 'Przenoszę do kwarantanny',
  przywrocenie: 'Przywracam na miejsce',
  pozwolenie: 'Czekam na odpowiedź w oknie zgody Windowsa',
  liczenie: 'Liczę, co zniknie',
  zgoda: 'Czekam na odpowiedź w oknie zgody Windowsa',
  kolejka: 'Zgoda jest. Czekam, aż skończy się inna praca w kwarantannie',
  sprawdzanie: 'Zgoda jest. Sprawdzam, czy nic się nie zmieniło',
  usuwanie: 'Usuwam trwale'
}
const questions = (p: BinProgress): boolean => p.what === 'zgoda' || p.what === 'pozwolenie'
/** The helper broke off and what it has done is being looked up: it may take minutes, and „Przerwij” ends that as well. Beside a question of Windows the note says something else. */
export const lookingWords = (p: BinProgress | null): string | null => (p?.note && !questions(p) ? p.note : null)
/** `share`: of the bar, null = how far it is nobody knows. `stops`: „Przerwij” still means something; once Windows asks, only its own window can say no. */
export function progressWords(p: BinProgress): { text: string; share: number | null; stops: boolean } {
  const asks = questions(p)
  const waits = lookingWords(p) !== null
  const doing = p.far && p.what === 'usuwanie' ? 'Usuwam z dysku sieciowego' : DOING[p.what]
  // Files are counted as they go; before that only the things are looked at, one after another.
  const files = p.what === 'usuwanie' && p.files?.total ? p.files : null
  const of = p.what === 'kolejka' ? null : (files ?? (p.total > 1 && !p.far ? p : null))
  if (asks || !of) return { text: `${doing}…`, share: null, stops: waits || (!asks && !p.far && (p.what === 'kolejka' || p.what === 'sprawdzanie' || p.what === 'usuwanie')) }
  return { text: `${doing}: ${formatNumber(of.done)} z ${files ? counted(of.total, 'pliku', 'plików', 'plików') : formatNumber(of.total)}`, share: (100 * of.done) / of.total, stops: true }
}

const JOURNAL_WHAT: Record<JournalEntry['what'], string> = {
  przeniesienie: 'Do kwarantanny',
  przywrocenie: 'Przywrócenie',
  usuniecie: 'Usunięcie trwałe',
  zmiana: 'Zmiana w systemie',
  cofniecie: 'Cofnięcie zmiany',
  odinstalowanie: 'Odinstalowanie',
  czyszczenie: 'Czyszczenie'
}

/** `note`: that nobody knows where the folders of a server really lie. What the agent does about it: NetRemoval.cs. */
export const linksWords = (note: string): string => `${note} Program przeniesie taki folder do kwarantanny, ale trwałego usunięcia może odmówić, żeby nie skasować plików z innego miejsca.`

/** Of a thing on a network disk the window knows only that it left the quarantine: what its server keeps, nobody says. */
export const journalWhat = (e: JournalEntry): string => (e.what === 'usuniecie' && e.of ? 'Usunięcie z kwarantanny' : JOURNAL_WHAT[e.what])

/** Of a network disk nobody counts what a removal broken off has taken: the entry has the numbers of the whole thing. */
const farPart = (e: JournalEntry): boolean => e.what === 'usuniecie' && !e.ok && !!e.of
const hasGone = (e: JournalEntry): boolean => e.files > 0 || e.bytes > 0 || !!e.names
export const FAILED = 'nie udało się'
/** Null = it went as it was ordered. */
export function journalOutcome(e: JournalEntry): string | null {
  if (e.ok) return null
  if (e.stayed === null) return 'nie wiadomo, ile zniknęło'
  return (e.stayed && hasGone(e)) || farPart(e) ? 'usunięto część' : FAILED
}
const amount = (t: BinTotals): string => `${counted(t.files, 'plik', 'pliki', 'plików')}, ${formatSize(t.bytes)}`
/** A file with several names takes its space until the last of them goes. */
function goneWords(e: JournalEntry): string {
  if (!e.names) return hasGone(e) ? `Zniknęło: ${amount(e)}` : 'Nie zniknął żaden plik'
  return `${plural(e.names, 'Zniknęła', 'Zniknęły', 'Zniknęło')} ${counted(e.names, 'nazwa pliku', 'nazwy plików', 'nazw plików')}. ${e.names === 1 ? 'Może on' : 'Mogą one'} mieć jeszcze inne nazwy, więc nie wiadomo, ile miejsca się zwolniło`
}
/** What the line of an entry has no room for. */
export function journalNote(e: JournalEntry): string | null {
  if (e.away) return 'Dysk z tą rzeczą nie jest podłączony. Dopiero gdy go podłączysz, będzie wiadomo, czy da się ją przywrócić.'
  if (e.ok) return null
  if (e.stayed) return `${goneWords(e)}. W kwarantannie zostało: ${amount(e.stayed)}.`
  if (e.stayed === null) return 'Nie wiadomo, ile z tego zniknęło, a ile zostało w kwarantannie.'
  return farPart(e) ? 'Nie wiadomo, ile z tego zniknęło. Reszta została w kwarantannie.' : null
}

/** How much space an entry is about; a change of a setting is about none, and no number is never written as 0. */
export function journalRoom(e: JournalEntry): string {
  if (e.unsized || e.names || e.mayStay || e.stayed === null || farPart(e)) return UNKNOWN
  if (e.what === 'zmiana' || e.what === 'cofniecie') return NOT_APPLICABLE
  // The program's own uninstaller does it, and nobody counts.
  return e.what === 'odinstalowanie' && !e.bytes && !e.files ? UNKNOWN : formatSize(e.bytes)
}

/** `inQuarantine`: the ids lying there now; null = the quarantine could not be read. */
export function journalUndo(e: JournalEntry, inQuarantine: ReadonlySet<string> | null): string {
  if (e.undo && inQuarantine?.has(e.undo.id)) return 'tak, z kwarantanny'
  if (e.away) return UNKNOWN
  if (!e.undo) return 'nie'
  if (e.undo.kind === 'zmiana') return 'tak, w „Co zamula”'
  return inQuarantine ? 'już nie' : UNKNOWN
}
