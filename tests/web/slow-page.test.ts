// @vitest-environment jsdom
/** „Co zamula” on a page with the keyboard: which button stands where, which window is on top, and what is promised. */
import { act, createElement as h, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AppState } from '../../src/renderer/store/app'
import type { ProgramRow } from '@shared/programs'
import type { Moment } from '@shared/recording'
import type { AddonEntry, Change, ProcessRow, ServiceEntry, StartupEntry, TaskEntry } from '@shared/slow'
import { UninstallAsked } from '../../src/renderer/features/programs/Dialogs'
import { uninstallHere, usePrograms } from '../../src/renderer/features/programs/store'
import { Culprits } from '../../src/renderer/features/slow/Culprits'
import { SlowPage } from '../../src/renderer/features/slow/SlowPage'
import { endProcess, useSlow } from '../../src/renderer/features/slow/store'
import { installEscape } from '../../src/renderer/lib/escape'
import { useApp } from '../../src/renderer/store/app'
import { useToasts } from '../../src/renderer/store/toasts'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const FOLDER = 'C:\\Program Files\\Gra'
const GAME = `${FOLDER}\\gra.exe`
const process = (o: Partial<ProcessRow> = {}): ProcessRow => ({ pid: 7, born: '1', name: 'Gra', program: GAME, publisher: null, protected: null, unread: false, windows: 1, endable: 'tak', why: null, service: null, services: null, cpuPercent: 1, memoryBytes: 1, readBytesPerSec: 0, writeBytesPerSec: 0, ...o })
const entry = { publisher: null, protected: null, changeId: null, program: GAME }
const startup = (o: Partial<StartupEntry> = {}): StartupEntry => ({ ...entry, id: 's', name: 'Gra', source: 'run-user', command: 'gra', gone: false, enabled: true, delayMinutes: null, ...o })
const service = (o: Partial<ServiceEntry> = {}): ServiceEntry => ({ ...entry, id: 'u', name: 'Pomoc', key: 'pomoc', description: null, start: 'auto', triggered: false, running: true, pid: 1, windows: false, changeable: 'tak', why: null, ...o })
const program = (o: Partial<ProgramRow> = {}): ProgramRow => ({ id: 'win:Gra', name: 'Gra', publisher: null, version: null, source: 'windows', installedAt: null, folder: FOLDER, executables: [], claimedBytes: null, canUninstall: true, builtIn: false, essential: null, lastUsed: null, state: 'nie-wiadomo', why: null, bytes: null, scan: null, keepReason: null, ...o })
const onedrive = { id: 'onedrive', warning: 'OneDrive przestanie synchronizować pliki.' } as const

let rows: ProcessRow[]
let lists: { startup: StartupEntry[]; tasks: TaskEntry[]; services: ServiceEntry[]; changes: Change[]; addons: AddonEntry[]; gaps: string[] }
const calls = { close: vi.fn(), kill: vi.fn(), undo: vi.fn(), setStartup: vi.fn(), setService: vi.fn(), uninstall: vi.fn() }
let root: Root
let removeEscape: () => void

const helper = (state: string) => useApp.setState({ helper: { agent: 'running', helper: { state } } as AppState['helper'] })
const programs = (...all: ProgramRow[]) => usePrograms.setState({ uninstalling: null, asking: null, finished: null, data: { rows: all, gaps: [], months: 6, historySince: null, profile: 'C:\\Users\\Test' } })

beforeEach(() => {
  rows = [process()]
  lists = { startup: [], tasks: [], services: [], changes: [], addons: [], gaps: [] }
  for (const c of Object.values(calls)) c.mockReset()
  calls.close.mockResolvedValue({ ok: true, value: { closed: false } })
  calls.uninstall.mockReturnValue(new Promise(() => undefined))
  const list = (read: () => unknown[], gaps: () => string[] = () => []) => async () => ({ ok: true, value: { entries: read(), gaps: gaps() } })
  const no = async () => ({ ok: false, error: 'Nie czytam.' })
  const slow = {
    // Slower than a click, faster than a person.
    processes: async () => (await new Promise((r) => setTimeout(r, 5)), { ok: true, value: { at: 1, ms: 1, cpuPercent: 1, memoryUsed: 1, memoryTotal: 2, rows } }),
    startup: list(() => lists.startup, () => lists.gaps),
    tasks: list(() => lists.tasks),
    services: list(() => lists.services),
    changes: list(() => lists.changes),
    addons: list(() => lists.addons),
    boots: no,
    facts: no,
    closeProcess: calls.close,
    killProcess: calls.kill,
    undo: calls.undo,
    setStartup: calls.setStartup,
    setService: calls.setService
  }
  Object.assign(window, { rs: { slow, programs: { list: no, uninstall: calls.uninstall } } })
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} unobserve() {} })
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(400)
  useSlow.setState({ tab: 'live', process: null, closing: null, forced: null, warn: null, starters: null, removing: null, busy: false })
  helper('ready')
  programs(program())
  root = createRoot(document.body.appendChild(document.createElement('div')))
  removeEscape = installEscape()
})
afterEach(() => {
  act(() => root.unmount())
  removeEscape()
  document.body.innerHTML = ''
  useToasts.setState({ toasts: [] })
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

const render = (node: ReactNode) => act(async () => root.render(node))
/** Waits inside `act`: the list is measured again and again, and every measurement renders. */
async function until(check: () => void): Promise<void> {
  for (let tries = 400; ; tries--) {
    await act(async () => new Promise((r) => setTimeout(r, 10)))
    try {
      return check()
    } catch (e) {
      if (!tries) throw e
    }
  }
}
const at = (id: string) => document.querySelector<HTMLElement>(`[data-testid="${id}"]`)
const all = (id: string) => [...document.querySelectorAll<HTMLElement>(`[data-testid="${id}"]`)]
const click = (id: string) => act(async () => at(id)!.click())
const key = (name: string) => act(async () => void document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true })))
const buttons = (within: string) => [...at(within)!.querySelectorAll('button')].map((b) => b.textContent + (b.disabled ? ' (wyłączone)' : ''))
const chosen = async (row = rows[0]!) => {
  await render(h(SlowPage))
  await until(() => expect(all('table-row').length).toBe(rows.length))
  await act(async () => useSlow.setState({ process: row }))
}

describe('a process that ends while it is on view', () => {
  beforeEach(() => void (lists.startup = [startup()]))

  it('leaves every button where it was, and an impatient click on „Zakończ” does nothing', async () => {
    await chosen()
    await until(() => expect(buttons('slow-bar')).toEqual(['Zakończ', 'Wyłącz to, co go uruchamia', 'Odinstaluj program']))
    rows = []
    await until(() => expect(buttons('slow-bar')).toEqual(['Zakończ (wyłączone)', 'Wyłącz to, co go uruchamia', 'Odinstaluj program']))
    expect(at('slow-why')!.textContent).toBe('Ten proces już nie działa.')
    await act(async () => at('slow-bar')!.querySelector('button')!.click())
    expect(calls.uninstall).not.toHaveBeenCalled()
  })

  it('does not move the keyboard in its menu to another action', async () => {
    await chosen()
    await until(() => expect(buttons('slow-bar')).toHaveLength(3))
    await act(async () => void all('table-row')[0]!.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 5, clientY: 5 })))
    expect(at('menu-heading')!.textContent).toBe('Gra')
    expect(document.activeElement).toBe(at('menu-process-end'))
    await key('ArrowDown')
    expect(document.activeElement).toBe(at('menu-starters-open'))
    rows = []
    await until(() => expect(at('menu-process-end')!.getAttribute('aria-disabled')).toBe('true'))
    expect(document.activeElement).toBe(at('menu-starters-open'))
    await key('Home')
    await key('Enter')
    expect(at('starters-dialog')).not.toBeNull()
    expect(calls.uninstall).not.toHaveBeenCalled()
  })

  it('is not taken for another one under the same number', async () => {
    await chosen()
    rows = [process({ born: '2', name: 'Inny', program: 'C:\\Inny\\inny.exe' })]
    await until(() => expect(at('slow-why')?.textContent).toBe('Ten proces już nie działa.'))
    expect(at('slow-bar')!.querySelector('[data-testid="slow-name"]')!.textContent).toBe('Gra')
  })
})

describe('the changes', () => {
  it('a service „Cofnij” could not start has „Uruchom”, which does the rest of it; nothing else that was undone has a button', async () => {
    const change = (id: string, o: Partial<Change>): Change => ({ id, at: 1, what: 'service', target: 'service:pomoc', name: 'Pomoc', summary: `Zmiana ${id}.`, delayMinutes: null, state: 'undone', ...o })
    const trouble = 'Usługa jeszcze nie działa.'
    lists.changes = [change('a', { trouble }), change('b', { what: 'stop', trouble }), change('c', {}), change('d', { what: 'startup', trouble: 'Nie da się odczytać.' }), change('e', { what: 'stop', state: 'changed-elsewhere', trouble: 'Nie ma czego cofać.' }), change('f', { what: 'stop', state: 'active' })]
    calls.undo.mockResolvedValue({ ok: true, value: { trouble: null } })
    useSlow.setState({ tab: 'changes' })
    await render(h(SlowPage))
    await until(() => expect(all('change')).toHaveLength(6))
    expect(all('change').map((c) => [...c.querySelectorAll('button')].map((b) => b.getAttribute('aria-label')))).toEqual([['Uruchom: Pomoc'], ['Uruchom: Pomoc'], [], [], [], ['Cofnij: Zmiana f.']])
    await click('change-start')
    await until(() => expect(calls.undo.mock.calls).toEqual([['a']]))
    await until(() => expect(useSlow.getState().busy).toBe(false))
  })
})

describe('what starts it', () => {
  it('a list with a gap is not a whole one: „nie wiadomo”, not „nic”', async () => {
    lists.gaps = ['Windows nie pozwala odczytać zadań w folderze „\\X”.']
    await chosen()
    await until(() => expect(at('starters')!.textContent).toBe('Nie wiadomo, co go uruchamia. Windows nie pozwala odczytać zadań w folderze „\\X”.'))
  })

  it('a program guessed only from the name of a folder with data ties nothing to it', async () => {
    programs(program({ name: 'Gwiazdozbiór' }))
    const pair = (folder: string) => {
      rows = [process({ program: `${folder}\\pomoc.exe` })]
      lists.startup = [startup({ program: `${folder}\\inny.exe` })]
    }
    pair('C:\\Users\\Test\\AppData\\Local\\Gwiazdozbiór')
    await chosen()
    await until(() => expect(at('slow-program')!.textContent).toBe('Program: Gwiazdozbiór.'))
    await until(() => expect(at('starters')!.textContent).toMatch(/^Nie znaleziono/))
    // The same two files in the folder of the program itself belong together.
    pair(FOLDER)
    await render(null)
    await chosen()
    await until(() => expect(at('starters')!.textContent).toBe('Może go uruchamiać: autostart „Gra”.'))
  })

  const opened = async () => {
    await chosen()
    await until(() => expect(at('starters-open')).not.toBeNull())
    await click('starters-open')
  }
  const ticks = () => all('starter').map((s) => s.querySelector('input')!)

  it('a protected one is not ticked, and the full promise needs every entry and whole lists', async () => {
    lists.startup = [startup(), startup({ id: 's2', name: 'OneDrive', protected: onedrive })]
    await opened()
    const words = () => at('starters-dialog')!.textContent
    expect(ticks().map((i) => i.checked)).toEqual([true, false])
    expect(words()).toContain('Zaznaczone nie będą go już uruchamiać.')
    expect(words()).not.toContain('nie będzie przez to ruszał sam')
    await act(async () => ticks()[1]!.click())
    expect(words()).toContain('Program nie będzie przez to ruszał sam.')
    await act(async () => useSlow.setState((s) => ({ starters: { ...s.starters!, whole: false } })))
    expect(words()).not.toContain('nie będzie przez to ruszał sam')
  })

  it('a refusal in Windows’ own window is no failure, and „Cofnięto” says what is not as before', async () => {
    lists.startup = [startup(), startup({ id: 's2', name: 'Zepsuty' })]
    lists.services = [service()]
    calls.setStartup.mockImplementation(async (id: string) => (id === 's' ? { ok: false, code: 'zgoda', error: 'Nie wyrażono zgody.' } : { ok: false, code: 'blad', error: 'Nie udało się.' }))
    calls.setService.mockResolvedValue({ ok: true, value: { id: 'c1', summary: 'Wyłączono usługę.' } })
    calls.undo.mockResolvedValue({ ok: true, value: { trouble: 'Usługa nie ruszyła.' } })
    await opened()
    await click('starters-confirm')
    await until(() => expect(at('starter-undo')).not.toBeNull())
    expect(all('starter-result').map((r) => [r.textContent, r.classList.contains('text-danger')])).toEqual([['Nie wyrażono zgody.', false], ['Nie udało się.', true], ['Wyłączono usługę.', false]])
    await click('starter-undo')
    await until(() => expect(all('starter-result')[2]!.textContent).toBe('Cofnięto. Usługa nie ruszyła.'))
  })
})

describe('a program whose file nobody could read', () => {
  const WHY = 'Nie udało się odczytać pliku tego programu, więc nie wiadomo, czy to zabezpieczenia komputera. RegulatedSpace go nie rusza.'
  const unread = { id: 'nie-wiadomo', warning: WHY } as const
  const menu = () => [...document.querySelectorAll('[role="menuitem"]')].map((m) => m.textContent)
  const openMenu = () => act(async () => void all('table-row')[0]!.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true })))
  /** Only the uninstaller of the program itself is left, and it says first what may be at stake. */
  const asks = async () => {
    await click('slow-uninstall')
    expect(calls.uninstall).not.toHaveBeenCalled()
    expect(at('uninstall-warning')?.textContent).toMatch(/nie wiadomo, czy to zabezpieczenia komputera\. Jeśli tak, po odinstalowaniu/)
    await act(async () => usePrograms.setState({ asking: null }))
  }

  it('is not kept from starting, and is uninstalled only after a question, also once it has ended', async () => {
    rows = [process({ endable: 'nie', why: WHY, protected: unread })]
    lists.startup = [startup()]
    await chosen()
    await until(() => expect(at('starters')?.textContent).toContain('autostart'))
    expect(buttons('slow-bar')).toEqual(['Zakończ (wyłączone)', 'Odinstaluj program'])
    await openMenu()
    expect(menu().join('|')).toContain('Odinstaluj program')
    expect(menu().join('|')).not.toContain('Wyłącz to, co go uruchamia')
    await act(async () => (document.querySelector('[data-testid="menu-slow-uninstall"]') as HTMLElement).click())
    expect(at('uninstall-warning')?.textContent).toContain('nie wiadomo, czy to zabezpieczenia')
    await act(async () => usePrograms.setState({ asking: null }))
    await asks()
    rows = []
    await until(() => expect(at('slow-bar')!.textContent).toContain('Ten proces już nie działa.'))
    expect(buttons('slow-bar')).toEqual(['Zakończ (wyłączone)', 'Odinstaluj program'])
    await asks()
    await act(async () => at('slow-uninstall')!.click())
    await click('uninstall-confirm')
    expect(calls.uninstall).toHaveBeenCalledWith('win:Gra')
  })

  it('of an administrator: the service may still end it, and everything else is as careful', async () => {
    rows = [process({ endable: 'zgoda', why: 'Windows zapyta o zgodę.', unread: true })]
    lists.startup = [startup()]
    await chosen()
    await until(() => expect(at('starters')?.textContent).toContain('autostart'))
    await asks()
    expect(buttons('slow-bar')).toEqual(['Zakończ', 'Odinstaluj program'])
    expect(at('slow-bar')!.textContent).toContain('nie wiadomo, czy to zabezpieczenia komputera.')
    // It can be ended, so nobody says that it is left alone, or that it will be asked first.
    expect(at('slow-bar')!.textContent).not.toMatch(/go nie rusza|nie zamknie się sam/)
    await openMenu()
    expect(menu().join('|')).not.toContain('Wyłącz to, co go uruchamia')
    await act(async () => (document.querySelector('[data-testid="menu-slow-uninstall"]') as HTMLElement).click())
    expect(at('uninstall-warning')?.textContent).toContain('nie wiadomo, czy to zabezpieczenia')
    await act(async () => usePrograms.setState({ asking: null }))
    await click('process-end')
    expect(at('force-dialog')!.textContent).toMatch(/nie wiadomo, czy to zabezpieczenia komputera\. Pomocnik sprawdzi to/)
    expect(at('force-dialog')!.textContent).toContain('Windows zapyta o zgodę.')
    expect(calls.close).not.toHaveBeenCalled()
    await key('Escape')
    rows = []
    await until(() => expect(at('slow-bar')!.textContent).toContain('Ten proces już nie działa.'))
    await asks()
    expect(calls.uninstall).not.toHaveBeenCalled()
  })

  it('is asked about in the same way on the other tabs', async () => {
    lists.startup = [startup({ protected: unread })]
    lists.services = [service({ protected: unread, changeable: 'nie', why: WHY })]
    lists.addons = [{ id: 'eksplorator:{1}', where: 'eksplorator', profile: null, name: 'Menu gry', version: null, enabled: true, program: `${FOLDER}\\menu.dll`, changeable: 'nie', why: WHY, protected: unread, changeId: null }]
    await render(h(SlowPage))
    for (const [tab, name] of [['startup', 'Gra'], ['services', 'Pomoc'], ['addons', 'Menu gry']] as const) {
      await act(async () => useSlow.setState({ tab }))
      await until(() => expect(at('slow-name')?.textContent).toContain(name))
      expect(at('slow-bar')!.textContent!.split(WHY)).toHaveLength(2)
      await asks()
    }
  })
})

describe('the question before force', () => {
  it('waits until the window on view is closed, and takes no key from it', async () => {
    let answer: (r: unknown) => void = () => undefined
    calls.close.mockReturnValue(new Promise((r) => (answer = r)))
    lists.startup = [startup()]
    await chosen()
    await until(() => expect(at('starters-open')).not.toBeNull())
    await click('process-end')
    await click('starters-open')
    await act(async () => answer({ ok: true, value: { closed: false } }))
    await until(() => expect(useSlow.getState().forced).not.toBeNull())
    expect(document.querySelectorAll('[role="dialog"]')).toHaveLength(1)
    expect(at('starters-dialog')!.contains(document.activeElement)).toBe(true)
    await key('Escape')
    expect(at('starters-dialog')).toBeNull()
    expect(at('force-dialog')!.contains(document.activeElement)).toBe(true)
    expect(document.activeElement!.textContent).toBe('Zostaw go')
    expect(calls.kill).not.toHaveBeenCalled()
  })

  it('of an administrator’s program: first close its window yourself, and no word that it did not listen', async () => {
    calls.close.mockResolvedValue({ ok: false, code: 'uprawnienia', error: 'Prawa administratora.' })
    rows = [process({ endable: 'zgoda' })]
    await chosen()
    await act(async () => endProcess(rows[0]!))
    await until(() => expect(at('force-dialog')).not.toBeNull())
    expect(at('force-dialog')!.textContent).toMatch(/Najpierw zamknij jego okno samodzielnie\..*prawami administratora/)
    expect(at('force-dialog')!.textContent).not.toContain('nie zamknął się po zwykłej prośbie')
  })

  it('that needs Windows’ consent cannot be answered yes while the helper is not ready', async () => {
    helper('missing')
    await render(h(SlowPage))
    const confirm = () => at('force-confirm') as HTMLButtonElement
    await act(async () => useSlow.setState({ forced: { row: process(), why: 'dziala', consent: true } }))
    expect(confirm().disabled).toBe(true)
    expect(at('force-dialog')!.textContent).toContain('Do tego potrzebna jest zgoda Windowsa')
    await act(async () => useSlow.setState({ forced: { row: process(), why: 'dziala', consent: false } }))
    expect(confirm().disabled).toBe(false)
  })
})

describe('the culprits of a recording', () => {
  const recorded = (o: { born?: string; program?: string } = {}) => [{ culprits: [{ pid: 7, name: 'gra', value: 1, usual: 0, ...o }] }] as unknown as Moment[]
  let id = 0
  const show = async (moments: Moment[]) => {
    await render(h(Culprits, { id: `r${++id}`, moments }))
    await until(() => expect(at('slow-why')?.textContent ?? '').not.toContain('Sprawdzam'))
    await until(() => expect(at('starters')?.textContent ?? '').not.toContain('Sprawdzam'))
  }
  beforeEach(() => void (lists.startup = [startup()]))

  it('the very process has every action, though the list calls it by another name', async () => {
    rows = [process({ name: 'Gra Roku' })]
    await show(recorded())
    expect(buttons('culprit')).toEqual(['Zakończ', 'Wyłącz to, co go uruchamia', 'Odinstaluj program'])
    expect(at('culprit-guess')).toBeNull()
    // It ends: its file is known by now, so what starts it can still be switched off, and nothing has moved.
    rows = []
    await act(async () => useSlow.setState((s) => ({ ended: s.ended + 1 })))
    await until(() => expect(buttons('culprit')).toEqual(['Zakończ (wyłączone)', 'Wyłącz to, co go uruchamia', 'Odinstaluj program']))
    // A namesake does not take its place.
    rows = [process({ pid: 9 })]
    await act(async () => useSlow.setState((s) => ({ ended: s.ended + 1 })))
    await until(() => expect(at('slow-why')!.textContent).toBe('Ten proces już nie działa, ale działa inny o tej samej nazwie.'))
    expect(buttons('culprit')[0]).toBe('Zakończ (wyłączone)')
  })

  it('another process of that name is only a guess: it can be asked to close, and nothing more', async () => {
    rows = [process({ pid: 90 })]
    await show(recorded())
    expect(at('culprit-guess')!.textContent).toMatch(/^To może być ten program/)
    expect(buttons('culprit')).toEqual(['Zakończ'])
  })

  it('that ended is what the recording says and no more', async () => {
    rows = [process({ pid: 90, name: 'gra', program: 'C:\\Inny\\gra.exe' })]
    await show(recorded({ born: '1', program: GAME }))
    expect(at('slow-command')!.textContent).toBe(GAME)
    expect(at('slow-why')!.textContent).toBe('Ten program teraz nie działa.')
    expect(buttons('culprit')).toEqual(['Zakończ (wyłączone)', 'Wyłącz to, co go uruchamia', 'Odinstaluj program'])
    // An older recording has no file, and a file of that name elsewhere is not made its own.
    rows = []
    await show(recorded())
    await until(() => expect(at('slow-command')!.textContent).toBe('Nie wiadomo, z którego pliku działa.'))
    expect(buttons('culprit')).toEqual(['Zakończ (wyłączone)'])
  })
})

it('a program of the list of the protected says what stops working before its uninstaller starts', async () => {
  await render(h(UninstallAsked))
  await act(async () => uninstallHere(program({ protected: onedrive, essential: 'w-tle' })))
  expect(at('uninstall-warning')!.textContent).toBe(onedrive.warning)
  expect(calls.uninstall).not.toHaveBeenCalled()
  // The warning alone is enough for the question.
  await act(async () => usePrograms.setState({ asking: null }))
  await act(async () => uninstallHere(program({ protected: onedrive })))
  expect(at('uninstall-warning')!.textContent).toBe(onedrive.warning)
  await act(async () => usePrograms.setState({ asking: null }))
  await act(async () => uninstallHere(program({ essential: 'sterownik' })))
  expect(at('uninstall-warning')!.textContent).toContain('To sterownik')
})
