/** Words, order and sums of the page „Kwarantanna”. */
import type { BinTotals } from '@shared/bin'
import { counted, formatSize, plural, UNKNOWN } from '@shared/format'
import { QUARANTINE_DAYS, type JournalEntry, type PutResult, type QuarantineItem } from '@shared/quarantine'

const DAY = 24 * 60 * 60_000
export const NOT_APPLICABLE = 'nie dotyczy'

const deadline = (i: QuarantineItem): number => i.movedAt + QUARANTINE_DAYS * DAY

/** `expired` is the service's word; the count of days is only for what it has not called ready yet. */
export function leftWords(item: QuarantineItem, now: number): string {
  if (item.expired) return 'gotowe do usunięcia'
  const days = Math.min(QUARANTINE_DAYS, Math.max(1, Math.ceil((deadline(item) - now) / DAY)))
  return `${plural(days, 'został', 'zostały', 'zostało')} ${counted(days, 'dzień', 'dni', 'dni')}`
}

/** What is ready on top, the longest waiting first; then what ends soonest. */
export const sortQuarantine = (items: readonly QuarantineItem[]): QuarantineItem[] => [...items].sort((a, b) => Number(b.expired) - Number(a.expired) || a.movedAt - b.movedAt)

export const totalsOf = (items: readonly QuarantineItem[]): BinTotals => items.reduce((a, i) => ({ files: a.files + i.files, bytes: a.bytes + i.bytes }), { files: 0, bytes: 0 })

/** What the sizes promise; null = all of it comes back, and there is nothing to add. */
export function returnWords(items: readonly QuarantineItem[]): string | null {
  const unsure = items.filter((i) => i.shared)
  if (!unsure.length) return null
  if (unsure.length === items.length) return 'Są tu pliki, które mają też inne nazwy, więc nie wiadomo, ile miejsca wróci.'
  const sure = totalsOf(items.filter((i) => !i.shared))
  return `Wróci ${formatSize(sure.bytes)}. Reszta to ${counted(unsure.length, 'pozycja', 'pozycje', 'pozycji')}, ${formatSize(totalsOf(unsure).bytes)}: tam są pliki, które mają też inne nazwy, więc nie wiadomo, ile miejsca wróci.`
}
/** The same of one thing, beside its path: the words of the question on the disk page. */
export const sharedNote = (i: QuarantineItem): string | undefined =>
  !i.shared ? undefined : i.dir ? 'Część plików ma inne nazwy poza tym folderem: ich miejsce nie wróci, dopóki one zostają.' : 'Ta sama treść ma inne nazwy: miejsce nie wróci, dopóki one zostają.'

/** Whose hand brought it there, when it was not this computer's. */
export const foreignNote = (i: QuarantineItem): string | undefined => (i.foreign === 'obca' ? 'przeniesiona na innym komputerze albo przez kogoś innego' : i.foreign ? 'nie wiadomo, kto ją tu przeniósł' : undefined)

/** `note`: the server of a network disk may have put it in a bin of its own, so „trwale” would promise too much. */
export const goneWord = (note?: string): string => (note ? 'Usunięto' : 'Usunięto trwale')

/** The service asks about the disks of this computer and the agent about the network ones, so both kinds at once are two questions. */
export const consentWords = (near: boolean, far: boolean): string =>
  near && far ? 'Windows zapyta o zgodę dwa razy: raz o dysk sieciowy i raz o dyski tego komputera. „Nie” w którymkolwiek oknie zostawia wszystko.' : 'Windows zapyta o zgodę.'
/** Beside every „Usuń trwale” that goes past the quarantine. */
export const forGoodNote = (near: boolean, far: boolean): string => `„Usuń trwale” omija kwarantannę i nie da się tego cofnąć. ${consentWords(near, far)}`
export const FOR_GOOD_NOTE = forGoodNote(true, false)

/** Why a thing stayed, with the program that holds it: the same on every screen that says it. */
export const refusal = (r: PutResult, otherwise = 'Nie udało się przenieść.'): string => `${r.error ?? otherwise}${r.detail ? ` Trzyma to program: ${r.detail}.` : ''}`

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

/** How much space an entry is about; a change of a setting is about none, and no number is never written as 0. */
export function journalRoom(e: JournalEntry): string {
  if (e.mayStay) return UNKNOWN
  if (e.files || e.bytes) return formatSize(e.bytes)
  return e.what === 'zmiana' || e.what === 'cofniecie' ? NOT_APPLICABLE : UNKNOWN
}

/** `inQuarantine`: the ids lying there now; null = the quarantine could not be read. */
export function journalUndo(e: JournalEntry, inQuarantine: ReadonlySet<string> | null): string {
  if (!e.undo) return 'nie'
  if (e.undo.kind === 'zmiana') return 'tak, w „Co zamula”'
  if (!inQuarantine) return UNKNOWN
  return inQuarantine.has(e.undo.id) ? 'tak, z kwarantanny' : 'już nie'
}
