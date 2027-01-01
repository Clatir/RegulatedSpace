/** Quarantine, tickets and the journal (docs/kontrakty.md 6). */
export const QUARANTINE_DAYS = 14

const FOLDER = '$regulatedspace.quarantine'
/** What a folder in the root of a disk is, by its name (helper/src/Common/QuarantineStore.cs); `obcy` = set aside, because nobody knows who made it. */
export function quarantineFolder(name: string): 'własny' | 'obcy' | null {
  const low = name.toLowerCase()
  if (!low.startsWith(FOLDER)) return null
  return low.includes('.obcy-') ? 'obcy' : 'własny'
}

export interface QuarantineItem {
  id: string
  /** Where it came from and where it goes back to. */
  path: string
  dir: boolean
  bytes: number
  files: number
  movedAt: number
  /** 14 days have passed: ready to be removed, and waiting for the user. */
  expired: boolean
  reason: string
  /** A removal for good was broken off in the middle: a part is already gone, and the numbers are what is left. */
  partial?: boolean
  /** Some of its files had another name elsewhere when it came: removing it will not give all of `bytes` back. */
  shared?: boolean
  /** On a network disk: its address, `\\\\server\\folder`. */
  share?: string
  /**
   * On a network disk, said by the window: this computer has no record of moving it, so another computer did or somebody else, who
   * could write any path there (`obca`); or the journal cannot be read or does not reach so far back.
   */
  foreign?: 'obca' | 'nie wiadomo'
}

/** What the scan knows about the thing: the service moves it only when the disk still says the same. */
export interface PutItem {
  path: string
  record: number
  seq: number
  bytes: number
  files: number
  /** From `files.measure`: the service moves it only while not a single file inside has changed. */
  stamp?: string
  /** Of a single file, ms UTC of a whole second: on a network disk nobody trusts `record` and `seq` (both 0), so the date tells. */
  mtime?: number
}

export interface PutResult {
  path: string
  id?: string
  /** `uprawnienia` = the account itself could not move it, so Windows has to be asked (`q.allow`). */
  code?: string
  error?: string
  /** The program that has it open. */
  detail?: string
  /** Some of its files have another name elsewhere: removing it will not give their space back. */
  shared?: boolean
}

export interface RestoreResult {
  id: string
  path?: string
  /** From a network disk: its name was taken, so it is back under another one. `path` alone does not tell: it may begin with another letter of the same share. */
  renamed?: true
  /** `uprawnienia` = where it came from only an administrator may write, so Windows has to be asked (`q.allowBack`). */
  code?: string
  error?: string
}

/** The reply to `q.allowBack {ids}`; after the consent `q.restore {ticketId}` answers for `ids`, in this order. `q.allow` says `paths` in place of `ids`. */
export interface BackTicket {
  ticketId: string
  /** Some of those asked for, at least one, always with all that goes to the same folder: the consent names every folder. The rest needs another. */
  ids: string[]
  files: number
  bytes: number
  summary: string
}

/** The reply to `q.ticket {ids}`; for more than fit in one message the parts before the last say `more`, and each brings the `draft` of the one before. */
export interface PurgeTicket {
  /** What may not go, each with its reason as long as they fit in one message; the ticket is about the rest. */
  left: { id: string; path?: string; code?: string; error?: string }[]
  ticketId: string
  files: number
  bytes: number
  /** What the message had room for; `morePaths` = how many are left out. */
  paths: string[]
  morePaths?: number
  /** What Windows' consent will say; the ticket is valid only with exactly this. */
  summary: string
}

export interface JournalEntry {
  id: string
  at: number
  what: 'przeniesienie' | 'przywrocenie' | 'usuniecie' | 'zmiana' | 'cofniecie' | 'odinstalowanie' | 'czyszczenie'
  /** One sentence. */
  summary: string
  path: string | null
  files: number
  bytes: number
  ok: boolean
  undo: { kind: 'kwarantanna' | 'zmiana'; id: string } | null
  /** Which thing of the quarantine it is about; not said of another account's. An older helper does not say it. */
  item?: string
  /** Of a thing removed for good: when it had come to the quarantine. */
  movedAt?: number
  /** Of a thing of a network disk that left the quarantine: which one it was, when it had come there, and its path under the letter of the list, when that is not `path`. */
  of?: { id: string; movedAt: number; seenAs?: string }
  /** Of a removal broken off in the middle (`ok` false): what stayed in the quarantine, while `files` and `bytes` are what is gone. null = nobody could count it. */
  stayed?: { files: number; bytes: number } | null
  /** So many names of files are gone, and no fewer files are counted: whether those have other names, and how much space came back, nobody knows. */
  names?: number
  /** It came and, as far as the journal knows, never left, and it lies on no disk that is connected now. */
  away?: boolean
  /** true = nobody knew how much came back: `files` and `bytes` are 0. */
  unsized?: boolean
  /** Removed from the quarantine, but its server has a bin of its own: nobody knows whether the space came back. */
  mayStay?: boolean
}
