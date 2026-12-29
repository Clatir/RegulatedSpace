/**
 * The installed programs, shared by „Programy” and „Do zrobienia” so that both count the same, and the one uninstall
 * that may be under way: it is followed also while another page is shown.
 */
import { create } from 'zustand'
import type { KeepReason, ProgramRow, ProgramsList, UninstallResult } from '@shared/programs'
import type { Protected } from '@shared/slow'
import { errorText } from '../../lib/errors'
import { useApp } from '../../store/app'
import { useNav } from '../../store/nav'
import { toast, toastError, toastUndo } from '../../store/toasts'
import type { ProgramFilter, ProgramSortKey } from './words'

export interface ProgramsState {
  data: ProgramsList | null
  error: string | null
  loading: boolean
  filter: ProgramFilter
  query: string
  sort: { key: ProgramSortKey; desc: boolean }
  selected: string | null
  uninstalling: ProgramRow | null
  /** The question before an uninstall, asked away from „Programy”. `guard`: of the file it was pointed at by. */
  asking: { program: ProgramRow; guard: Protected | null } | null
  /** The answer of the last uninstall until its window is closed. */
  finished: { program: ProgramRow; result: UninstallResult } | null
  /** Games whose removal the person finishes in the window of their library. */
  waiting: ProgramRow[]
}

export const usePrograms = create<ProgramsState>(() => ({ data: null, error: null, loading: false, filter: 'wszystkie', query: '', sort: { key: 'bytes', desc: true }, selected: null, uninstalling: null, asking: null, finished: null, waiting: [] }))

const set = usePrograms.setState

let round = 0
/** The rows on view stay while they are read again. */
export async function reloadPrograms(): Promise<void> {
  const mine = ++round
  set({ loading: true })
  let next: Partial<ProgramsState>
  try {
    const r = await window.rs.programs.list()
    next = r.ok ? { data: r.value, error: null } : { data: null, error: r.error }
  } catch (e) {
    next = { data: null, error: errorText(e) }
  }
  if (mine !== round) return
  set({ ...next, loading: false })
  if (next.data) await lookForWaited(next.data.rows)
}

/** A game that left the list since its library was opened: now what it left behind can be looked for. */
async function lookForWaited(rows: readonly ProgramRow[]): Promise<void> {
  for (const program of usePrograms.getState().waiting) {
    if (rows.some((r) => r.id === program.id)) continue
    const open = usePrograms.getState().finished
    // The window of another program is being read: this one waits for the next look.
    if (open && open.program.id !== program.id) return
    set((s) => ({ waiting: s.waiting.filter((w) => w.id !== program.id) }))
    try {
      const r = await window.rs.programs.leftovers(program.id)
      if (r.ok && r.value.gone) tellFinished(program, r.value)
      else if (!r.ok) toastError(`Nie udało się sprawdzić, co zostało po „${program.name}”. ${r.error}`)
    } catch (e) {
      toastError(e)
    }
  }
}

function tellFinished(program: ProgramRow, result: UninstallResult): void {
  set({ finished: { program, result } })
  if (!['programs', 'disk', 'slow'].includes(useNav.getState().page)) toast(`„${program.name}”: wynik odinstalowania jest na ekranie „Programy”.`)
}

let started = false
export function loadPrograms(): void {
  if (!started) {
    started = true
    // Back from the window of the library: the game may be gone.
    window.addEventListener('focus', () => {
      if (usePrograms.getState().waiting.length) void reloadPrograms()
    })
    useApp.subscribe((now, was) => {
      if ((now.helper?.agent === 'running' && was.helper?.agent !== 'running') || (now.helper?.helper?.state === 'ready' && was.helper?.helper?.state !== 'ready')) void reloadPrograms()
    })
  }
  void reloadPrograms()
}

export async function setMonths(months: number): Promise<void> {
  const now = useApp.getState().settings?.programs
  if (!now || now.months === months) return
  try {
    useApp.setState({ settings: await window.rs.settings.set({ programs: { ...now, months } }) })
    await reloadPrograms()
  } catch (e) {
    toastError(e)
  }
}

async function mark(id: string, reason: KeepReason | null): Promise<boolean> {
  const r = await window.rs.programs.keep(id, reason)
  if (!r.ok) toastError(r.error)
  else await reloadPrograms()
  return r.ok
}

/** „Zostaw” with its reason, or null to take it back; either can be undone. */
export async function keepProgram(row: ProgramRow, reason: KeepReason | null): Promise<void> {
  const before = row.keepReason
  try {
    if (await mark(row.id, reason)) toastUndo(reason ? `Zostawiono „${row.name}” (${reason}).` : `„${row.name}” nie jest już zostawiony.`, () => mark(row.id, before))
  } catch (e) {
    toastError(e)
  }
}

/** Pointed at on the disk: its uninstaller starts at once. Our question comes first only where no other would, or where more than the program is at stake. */
export function uninstallHere(row: ProgramRow, guard: Protected | null = null): void {
  if (row.quiet || row.builtIn || row.essential || row.protected || guard) set({ asking: { program: row, guard } })
  else void uninstall(row)
}

/** One at a time (D28); resolves when the program's own uninstaller and all it opened have ended. */
export async function uninstall(row: ProgramRow): Promise<void> {
  if (usePrograms.getState().uninstalling) return
  set({ uninstalling: row, finished: null })
  try {
    const r = await window.rs.programs.uninstall(row.id)
    if (!r.ok) toastError(`Nie udało się odinstalować „${row.name}”. ${r.error}`)
    else {
      if (r.value.launcher && !r.value.gone) set((s) => ({ waiting: [...s.waiting.filter((w) => w.id !== row.id), row] }))
      tellFinished(row, r.value)
    }
  } catch (e) {
    toastError(e)
  }
  set({ uninstalling: null })
  await reloadPrograms()
}
