/** What starts a program (docs/kontrakty.md 5): entries of autostart, tasks and services whose file is its own. Pure. */
import type { ServiceEntry, StartupEntry, TaskEntry } from './slow'

export interface StarterLists {
  startup: readonly StartupEntry[]
  tasks: readonly TaskEntry[]
  services: readonly ServiceEntry[]
}

/**
 * `plik`: the very same file, certain. `wspolny`: the same file, but one that runs whatever it is told to. `program`:
 * another file of the same installed program.
 */
export type StarterHow = 'plik' | 'wspolny' | 'program'

export type Starter = { how: StarterHow } & ({ kind: 'startup'; entry: StartupEntry } | { kind: 'task'; entry: TaskEntry } | { kind: 'service'; entry: ServiceEntry })

const nameOf = (path: string): string => path.slice(path.lastIndexOf('\\') + 1).toLowerCase()
/** Their file says nothing about what they run. */
const RUNS_ANYTHING = new Set(['rundll32.exe', 'dllhost.exe', 'regsvr32.exe', 'cmd.exe', 'conhost.exe', 'powershell.exe', 'pwsh.exe', 'wscript.exe', 'cscript.exe', 'mshta.exe', 'msiexec.exe', 'explorer.exe', 'java.exe', 'javaw.exe', 'python.exe', 'pythonw.exe', 'node.exe'])
/** Holds most services of Windows at once. */
const SERVICES_HOST = 'svchost.exe'
const ORDER: readonly StarterHow[] = ['plik', 'wspolny', 'program']

/**
 * `service`: the id of the service this is the process of, when it is one. `owner` names the installed program whose
 * folder holds a file, null when that is not known for certain.
 */
export function startersOf(of: { program: string | null; service?: string | null }, lists: StarterLists, owner: (path: string) => string | null): Starter[] {
  const file = of.program?.toLowerCase() ?? null
  const mine = of.program ? owner(of.program) : null
  const how = (program: string | null): StarterHow | null => {
    if (!file || !program) return null
    if (program.toLowerCase() === file) return nameOf(file) === SERVICES_HOST ? null : RUNS_ANYTHING.has(nameOf(file)) ? 'wspolny' : 'plik'
    return mine !== null && owner(program) === mine ? 'program' : null
  }
  const found: Starter[] = []
  for (const entry of lists.startup) {
    const h = entry.enabled || entry.delayMinutes !== null ? how(entry.program) : null
    if (h) found.push({ kind: 'startup', entry, how: h })
  }
  for (const entry of lists.tasks) {
    const h = entry.enabled ? how(entry.program) : null
    if (h) found.push({ kind: 'task', entry, how: h })
  }
  for (const entry of lists.services) {
    const h = entry.start === 'disabled' ? null : entry.id === of.service ? 'plik' : how(entry.program)
    if (h) found.push({ kind: 'service', entry, how: h })
  }
  return found.sort((a, b) => ORDER.indexOf(a.how) - ORDER.indexOf(b.how))
}

/** The file of a program known only by its name; null when no known file or more than one is called so. */
export function fileNamed(name: string, known: Iterable<string | null>): string | null {
  const wanted = name.toLowerCase()
  let found: string | null = null
  for (const path of known) {
    if (!path || nameOf(path) !== wanted) continue
    if (found && found.toLowerCase() !== path.toLowerCase()) return null
    found ??= path
  }
  return found
}
