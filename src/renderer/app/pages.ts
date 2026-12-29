/** The pages of the program, in the menu's order. A new page is one entry here. */
import type { ComponentType } from 'react'
import { CleanIcon, DiskIcon, OldIcon, ProgramsIcon, QuarantineIcon, SettingsIcon, SlowIcon, TodoIcon } from '../components/icons'
import { CleanPage } from '../features/clean/CleanPage'
import { OldPage } from '../features/old/OldPage'
import { ProgramsPage } from '../features/programs/ProgramsPage'
import { QuarantinePage } from '../features/quarantine/QuarantinePage'
import { DiskPage } from '../features/scan/DiskPage'
import { SettingsPage } from '../features/settings/SettingsPage'
import { SlowPage } from '../features/slow/SlowPage'
import { TodoPage } from '../features/todo/TodoPage'

export interface PageDef {
  id: string
  name: string
  icon: ComponentType
  Component: ComponentType
  order: number
}

const DEFS: PageDef[] = [
  { id: 'todo', name: 'Do zrobienia', icon: TodoIcon, Component: TodoPage, order: 10 },
  { id: 'disk', name: 'Dysk', icon: DiskIcon, Component: DiskPage, order: 20 },
  { id: 'slow', name: 'Co zamula', icon: SlowIcon, Component: SlowPage, order: 30 },
  { id: 'programs', name: 'Programy', icon: ProgramsIcon, Component: ProgramsPage, order: 40 },
  { id: 'clean', name: 'Czyszczenie', icon: CleanIcon, Component: CleanPage, order: 45 },
  { id: 'old', name: 'Stare pliki', icon: OldIcon, Component: OldPage, order: 47 },
  { id: 'quarantine', name: 'Kwarantanna', icon: QuarantineIcon, Component: QuarantinePage, order: 50 },
  { id: 'settings', name: 'Ustawienia', icon: SettingsIcon, Component: SettingsPage, order: 1000 }
]

export const PAGES: readonly PageDef[] = [...DEFS].sort((a, b) => a.order - b.order)

/** Ctrl+digit for the pages in the menu's order, Ctrl+, for the settings. */
export function pageKeys(id: string): string | null {
  if (id === 'settings') return 'Ctrl+,'
  const digit = PAGES.filter((p) => p.id !== 'settings').findIndex((p) => p.id === id) + 1
  return digit >= 1 && digit <= 9 ? `Ctrl+${digit}` : null
}

/** The page a pressed Ctrl key leads to (by the physical key, any keyboard layout). */
export function pageOfCode(code: string): string | null {
  if (code === 'Comma') return 'settings'
  const digit = /^(?:Digit|Numpad)([1-9])$/.exec(code)?.[1]
  return digit ? (PAGES.filter((p) => p.id !== 'settings')[Number(digit) - 1]?.id ?? null) : null
}
