/** Is a program used (D26, D27, D31)? A pure decision over the traces Windows keeps; without proof the answer is „nie wiadomo”. */
import type { ProgramEntry, UsageCoverage, UsageSource, UsageTrace } from './programs'

export const DEFAULT_UNUSED_MONTHS = 6
export const MONTH_MS = 30.44 * 24 * 60 * 60_000

export const SOURCE_NAME: Record<UsageSource, string> = {
  userassist: 'menu Start i skróty',
  prefetch: 'ślady startu programów w Windowsie',
  bam: 'spis ostatnio działających programów w Windowsie',
  srum: 'miesięczna statystyka zużycia w Windowsie',
  launcher: 'biblioteka gier',
  historia: 'własna historia RegulatedSpace'
}

/** These notice every start of a program, whoever started it; the rest only a start from the Start menu or a library. */
const SEES_EVERY_START: readonly UsageSource[] = ['prefetch', 'srum', 'historia']

export interface Usage {
  lastUsed: { at: number; source: UsageSource } | null
  state: 'uzywany' | 'nieuzywany' | 'nie-wiadomo'
  /** Why there is no answer, or why the program is never called unused; a full sentence. */
  why: string | null
}

const fold = (s: string): string => s.toLowerCase().replace(/\//g, '\\')
const base = (p: string): string => p.slice(p.lastIndexOf('\\') + 1)

/** The root of a disk or a folder that many programs share: a trace from there is no trace of this one. `folder` is folded. */
const SHARED = /^[a-z]:\\(?:(?:program files(?: \(x86\))?(?:\\common files)?|programdata|windows|users(?:\\[^\\]+)?)\\)?$/

/** The traces of a program: a file inside its folder, one of its executables, or – when a trace keeps no path – its name. */
export function tracesOf(p: ProgramEntry, traces: readonly UsageTrace[], ambiguous: ReadonlySet<string>): UsageTrace[] {
  const folder = p.folder ? `${fold(p.folder).replace(/\\+$/, '')}\\` : null
  const programs = new Set(p.executables.map(fold))
  const names = new Set([...programs].map(base).filter((n) => !ambiguous.has(n)))
  return traces.filter((t) => {
    const at = fold(t.program)
    if (!at.includes('\\')) return names.has(at)
    return programs.has(at) || (folder !== null && !SHARED.test(folder) && at.startsWith(folder))
  })
}

/** File names that belong to more than one installed program (`launcher.exe`, `update.exe`): a bare name proves nothing. */
export function ambiguousNames(programs: readonly ProgramEntry[]): Set<string> {
  const owner = new Map<string, string>()
  const out = new Set<string>()
  for (const p of programs) {
    for (const name of new Set(p.executables.map((e) => base(fold(e))))) {
      if (owner.has(name) && owner.get(name) !== p.id) out.add(name)
      owner.set(name, p.id)
    }
  }
  return out
}

export function usageOf(p: ProgramEntry, o: { traces: readonly UsageTrace[]; coverage: readonly UsageCoverage[]; ambiguous: ReadonlySet<string>; now: number; months: number }): Usage {
  const mine = tracesOf(p, o.traces, o.ambiguous).filter((t) => t.at > 0 && t.at <= o.now)
  const last = mine.length ? mine.reduce((a, b) => (b.at > a.at ? b : a)) : null
  const lastUsed = last && { at: last.at, source: last.source }
  const limit = o.now - o.months * MONTH_MS
  if (lastUsed && lastUsed.at >= limit) return { lastUsed, state: 'uzywany', why: null }
  const unknown = (why: string): Usage => ({ lastUsed, state: 'nie-wiadomo', why })
  if (p.essential) {
    return unknown({ sterownik: 'To sterownik. Działa bez otwierania.', zabezpieczenia: 'To zabezpieczenie. Działa bez otwierania.', skladnik: 'To składnik, z którego korzystają inne programy.', 'w-tle': 'Ten program działa w tle, bez otwierania.' }[p.essential])
  }
  if (p.installedAt === null) return unknown('Nie wiadomo, kiedy program został zainstalowany.')
  if (p.installedAt > limit) return unknown('Program jest zainstalowany krócej niż wybrany czas.')
  if (!lastUsed) return unknown('Windows nie ma śladu, że program był kiedykolwiek używany, więc nie wiadomo, od kiedy.')
  const sees = o.coverage.some((c) => c.since !== null && c.since <= limit && (SEES_EVERY_START.includes(c.source) || (c.source === 'launcher' && lastUsed.source === 'launcher')))
  if (!sees) return unknown('Ślady w Windowsie nie sięgają tak daleko, jak wybrany czas. Od instalacji RegulatedSpace zbiera własną historię.')
  return { lastUsed, state: 'nieuzywany', why: null }
}
