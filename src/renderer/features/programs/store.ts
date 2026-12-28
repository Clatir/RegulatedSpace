/**
 * The installed programs, shared by „Programy” and „Do zrobienia” so that both count the same, and the one uninstall
 * that may be under way: it is followed also while another page is shown.
 */
import { create } from 'zustand'
import type { KeepReason, ProgramRow, ProgramsList, UninstallResult } from '@shared/programs'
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
  /** The answer of the last uninstall until its window is closed. */
  finished: { program: ProgramRow; result: UninstallResult } | null
}

export const usePrograms = create<ProgramsState>(() => ({ data: null, error: null, loading: false, filter: 'wszystkie', query: '', sort: { key: 'bytes', desc: true }, selected: null, uninstalling: null, finished: null }))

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
  if (mine === round) set({ ...next, loading: false })
}

let started = false
export function loadPrograms(): void {
  if (!started) {
    started = true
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

/** One at a time (D28); resolves when the program's own uninstaller and all it opened have ended. */
export async function uninstall(row: ProgramRow): Promise<void> {
  if (usePrograms.getState().uninstalling) return
  set({ uninstalling: row, finished: null })
  try {
    const r = await window.rs.programs.uninstall(row.id)
    if (!r.ok) toastError(`Nie udało się odinstalować „${row.name}”. ${r.error}`)
    else {
      set({ finished: { program: row, result: r.value } })
      if (useNav.getState().page !== 'programs') toast(`Deinstalator „${row.name}” skończył. Wynik jest na ekranie „Programy”.`)
    }
  } catch (e) {
    toastError(e)
  }
  set({ uninstalling: null })
  await reloadPrograms()
}
