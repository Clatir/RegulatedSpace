/** The one change under way on „Co zamula”: nothing pressed is lost, and nothing is done twice. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Outcome } from '@shared/api'
import type { Change, ProcessRow, SavedRecording, ServiceEntry, SlowApi, StartupEntry, TaskEntry } from '@shared/slow'
import type { Starter } from '@shared/starters'
import type { SystemSettings } from '@shared/system'
import { change, endProcess, forceProcess, load, openAddons, showAll, stopService, switchOffAll, undoChange, useSlow, watched, watchRecorder, type Switched } from '../../src/renderer/features/slow/store'
import { go } from '../../src/renderer/store/nav'
import { pressToast, useToasts } from '../../src/renderer/store/toasts'

const made: Outcome<Change> = { ok: true, value: { id: 'c1', at: 1, what: 'startup', target: 'run-user:A', name: 'A', summary: 'Wyłączono „A” z autostartu.', delayMinutes: null, state: 'active' } }
const entry = { name: 'A', protected: null }

let lists: () => void
const slow = { undo: vi.fn(async (): Promise<Outcome<{ trouble: string | null }>> => ({ ok: true, value: { trouble: null } })) }
beforeEach(() => {
  slow.undo.mockClear()
  useToasts.setState({ toasts: [] })
  // The lists are read again after a change, and that takes as long as the test wants.
  const waits = new Promise<Outcome<unknown>>((r) => (lists = () => r({ ok: true, value: { entries: [], gaps: [] } })))
  const list = () => waits
  vi.stubGlobal('window', { rs: { slow: { ...slow, changes: list, startup: list, tasks: list, services: list } } })
})
const settled = async (): Promise<void> => {
  lists()
  await vi.waitFor(() => expect(useSlow.getState().busy).toBe(false))
}

describe('one change after another', () => {
  it('„Cofnij” pressed while the lists are still being read takes the change back', async () => {
    change(entry, 'startup', async () => made)
    await vi.waitFor(() => expect(useToasts.getState().toasts).toHaveLength(1))
    expect(useSlow.getState().busy).toBe(true)
    pressToast(useToasts.getState().toasts[0]!.id)
    await vi.waitFor(() => expect(slow.undo).toHaveBeenCalledExactlyOnceWith('c1'))
    await settled()
  })

  it('„Cofnij” pressed during another change waits for its turn', async () => {
    let answer: (r: Outcome<Change>) => void = () => undefined
    change(entry, 'startup', () => new Promise((r) => (answer = r)))
    const back = undoChange('c0')
    await new Promise((r) => setTimeout(r, 5))
    expect(slow.undo).not.toHaveBeenCalled()
    answer(made)
    lists()
    await back
    expect(slow.undo).toHaveBeenCalledExactlyOnceWith('c0')
    await settled()
  })

  it('a warning that only the service gave can be agreed to at once', async () => {
    const run = vi.fn(async (ack: boolean): Promise<Outcome<Change>> => (ack ? made : { ok: false, code: 'ostrzezenie', error: 'Przestanie synchronizować.' }))
    change(entry, 'startup', run)
    await vi.waitFor(() => expect(useSlow.getState().warn).not.toBeNull())
    useSlow.getState().warn!.go()
    expect(useSlow.getState().warn).toBeNull()
    await vi.waitFor(() => expect(run.mock.calls).toEqual([[false], [true]]))
    await settled()
  })

  it('a second click of a button does nothing', async () => {
    const run = vi.fn(async () => made)
    change(entry, 'startup', run)
    change(entry, 'startup', run)
    await settled()
    expect(run).toHaveBeenCalledTimes(1)
  })
})

it('what is not as before after „Cofnij” is said', async () => {
  slow.undo.mockResolvedValueOnce({ ok: true, value: { trouble: 'Usługa „A” nie ruszyła.' } })
  const back = undoChange('c1')
  lists()
  expect(await back).toEqual({ trouble: 'Usługa „A” nie ruszyła.' })
  expect(useToasts.getState().toasts.map((t) => t.text)).toEqual(['Cofnięto zmianę. Usługa „A” nie ruszyła.'])
})

it('a service is stopped without a warning only when it is not protected, and with `ack` only after the yes', async () => {
  const stop = vi.fn(async () => ({ ok: true, value: { running: false, trouble: null, changeId: 'c4' } }))
  const list = async () => ({ ok: true, value: { entries: [], gaps: [] } })
  vi.stubGlobal('window', { rs: { slow: { stopService: stop, changes: list, startup: list, tasks: list, services: list } } })
  const service = (o: Partial<ServiceEntry>) => ({ id: 'service:a', name: 'A', protected: null, ...o }) as ServiceEntry
  const idle = () => vi.waitFor(() => expect(useSlow.getState().busy).toBe(false))
  stopService(service({}))
  await idle()
  expect(stop.mock.calls).toEqual([['service:a', false]])
  stopService(service({ protected: { id: 'argus', warning: 'Wentylatory.' } }))
  expect(useSlow.getState().warn).toMatchObject({ warning: 'Wentylatory.' })
  expect(stop).toHaveBeenCalledTimes(1)
  useSlow.getState().warn!.go()
  await idle()
  expect(stop.mock.calls[1]).toEqual(['service:a', true])
  // „Cofnij” starts it again.
  const said = useToasts.getState().toasts.at(-1)!
  expect(said).toMatchObject({ text: 'Zatrzymano usługę „A”. Jej start się nie zmienił.', action: { label: 'Cofnij' } })
  const undo = vi.fn(async () => ({ ok: true, value: { trouble: null } }))
  Object.assign(window.rs.slow, { undo })
  pressToast(said.id)
  await vi.waitFor(() => expect(undo).toHaveBeenCalledExactlyOnceWith('c4'))
  await idle()
})

it('what was not stopped by us has no „Cofnij”, and is not called stopped', async () => {
  const list = async () => ({ ok: true, value: { entries: [], gaps: [] } })
  const a = { id: 'service:a', name: 'A', protected: null } as ServiceEntry
  for (const [trouble, text] of [[null, 'Usługa „A” już nie działała.'], ['Usługa znowu działa, więc nie ma czego cofać.', 'Usługa znowu działa, więc nie ma czego cofać.']]) {
    useToasts.setState({ toasts: [] })
    vi.stubGlobal('window', { rs: { slow: { stopService: async () => ({ ok: true, value: { running: false, trouble, changeId: null } }), changes: list, startup: list, tasks: list, services: list } } })
    stopService(a)
    await vi.waitFor(() => expect(useSlow.getState().busy).toBe(false))
    expect(useToasts.getState().toasts).toMatchObject([{ text }])
    expect(useToasts.getState().toasts[0]!.action).toBeUndefined()
  }
})

it('„Pokaż wszystkie” of one tab leaves the filters of the others', () => {
  useSlow.setState({ filters: { services: 'windows', tasksAtStart: true, tasksOfWindows: false } })
  showAll('startup')
  expect(useSlow.getState().filters).toEqual({ services: 'windows', tasksAtStart: true, tasksOfWindows: false })
  showAll('tasks')
  expect(useSlow.getState().filters).toEqual({ services: 'windows', tasksAtStart: false, tasksOfWindows: true })
})

describe('ending a process', () => {
  const row = (o: Partial<ProcessRow> = {}): ProcessRow => ({ pid: 7, born: '123', name: 'gra.exe', program: 'C:\\Gra\\gra.exe', publisher: null, protected: null, unread: false, windows: 1, endable: 'tak', why: null, service: null, services: [], cpuPercent: 0, memoryBytes: 1, readBytesPerSec: 0, writeBytesPerSec: 0, ...o })
  const cloud = row({ name: 'OneDrive.exe', protected: { id: 'onedrive', warning: 'Przestanie synchronizować.' }, endable: 'nie', why: 'Można go tylko poprosić o zamknięcie.' })
  type Close = Awaited<ReturnType<SlowApi['closeProcess']>>
  const with_ = (close: Close, now: ProcessRow[] = []) => {
    const calls = { closeProcess: vi.fn(async () => close), killProcess: vi.fn(async (): Promise<Outcome> => ({ ok: true, value: undefined })), processes: vi.fn(async () => ({ ok: true, value: { rows: now } })) }
    vi.stubGlobal('window', { rs: { slow: calls } })
    return calls
  }
  const texts = (): string[] => useToasts.getState().toasts.map((t) => t.text)
  const quiet = () => vi.waitFor(() => expect(useSlow.getState().closing).toBeNull())
  beforeEach(() => useSlow.setState({ closing: null, forced: null, warn: null }))

  it('a program that closes needs no force', async () => {
    const calls = with_({ ok: true, value: { closed: true } })
    endProcess(row())
    await quiet()
    expect(calls.closeProcess).toHaveBeenCalledExactlyOnceWith({ pid: 7, born: '123' }, false)
    expect(texts()).toEqual(['Zakończono „gra.exe”.'])
    expect(useSlow.getState().forced).toBeNull()
    expect(calls.killProcess).not.toHaveBeenCalled()
  })

  it('force is a question of its own, asked when the program stays or has no window', async () => {
    const calls = with_({ ok: true, value: { closed: false } })
    endProcess(row())
    await quiet()
    expect(useSlow.getState().forced).toMatchObject({ why: 'dziala', consent: false })
    expect(calls.killProcess).not.toHaveBeenCalled()
    await forceProcess(row())
    expect(calls.killProcess).toHaveBeenCalledExactlyOnceWith({ pid: 7, born: '123' })
    calls.closeProcess.mockClear()
    endProcess(row({ windows: 0, endable: 'zgoda' }))
    expect(useSlow.getState().forced).toMatchObject({ why: 'bez-okien', consent: true })
    expect(calls.closeProcess).not.toHaveBeenCalled()
  })

  it('a window of an administrator’s program: force with a consent', async () => {
    with_({ ok: false, code: 'uprawnienia', error: 'Okno administratora.' })
    endProcess(row())
    await quiet()
    // It never got the request, so nobody says that it did not listen.
    expect(useSlow.getState().forced).toMatchObject({ why: 'prawa', consent: true })
    expect(texts()).toEqual([])
  })

  it('one whose file nobody could read is not asked to close: only the service may judge it, after a consent', () => {
    const calls = with_({ ok: true, value: { closed: true } })
    for (const windows of [0, 1]) {
      useSlow.setState({ forced: null })
      endProcess(row({ endable: 'zgoda', unread: true, windows }))
      expect(useSlow.getState().forced).toMatchObject({ why: 'nieczytelny', consent: true })
    }
    expect(calls.closeProcess).not.toHaveBeenCalled()
  })

  it('„brak” is told apart: it ended by itself, or it only has no window any more', async () => {
    with_({ ok: false, code: 'brak', error: 'Nie ma.' })
    endProcess(row())
    await quiet()
    expect(texts()).toEqual(['Zakończono „gra.exe”.'])
    // Another process under the same number is not the one that was asked.
    with_({ ok: false, code: 'brak', error: 'Nie ma.' }, [row({ born: '999' })])
    endProcess(row())
    await quiet()
    expect(useSlow.getState().forced).toBeNull()
    with_({ ok: false, code: 'brak', error: 'Nie ma.' }, [row()])
    endProcess(row())
    await quiet()
    expect(useSlow.getState().forced).toMatchObject({ why: 'bez-okien' })
  })

  it('force for one that has just ended by itself is no failure; without the helper it is', async () => {
    const calls = with_({ ok: true, value: { closed: false } })
    calls.killProcess.mockResolvedValue({ ok: false, code: 'brak', error: 'Ten proces już się zakończył.' })
    const before = useSlow.getState().ended
    await forceProcess(row())
    expect(useToasts.getState().toasts).toMatchObject([{ kind: 'info', text: 'Zakończono „gra.exe”.' }])
    expect(useSlow.getState().ended).toBe(before + 1)
    useToasts.setState({ toasts: [] })
    with_({ ok: true, value: { closed: false } }, [row()]).killProcess.mockResolvedValue({ ok: false, code: 'brak', error: 'Nie ma pomocnika.' })
    await forceProcess(row())
    expect(useToasts.getState().toasts).toMatchObject([{ kind: 'error', text: 'Nie ma pomocnika.' }])
  })

  it('a protected program is asked after its warning, and never forced', async () => {
    const calls = with_({ ok: true, value: { closed: false } })
    endProcess(cloud)
    expect(calls.closeProcess).not.toHaveBeenCalled()
    useSlow.getState().warn!.go()
    await quiet()
    expect(calls.closeProcess).toHaveBeenCalledExactlyOnceWith({ pid: 7, born: '123' }, true)
    expect(useSlow.getState().forced).toBeNull()
    expect(texts()[0]).toContain('nie kończy go siłą')
    calls.closeProcess.mockClear()
    endProcess({ ...cloud, windows: 0 })
    endProcess({ ...cloud, protected: { id: 'zabezpieczenia', warning: 'Zabezpieczenia.' } })
    endProcess(row({ endable: 'nie' }))
    expect(calls.closeProcess).not.toHaveBeenCalled()
    expect(useSlow.getState()).toMatchObject({ warn: null, forced: null })
  })
})

it('what starts a program is switched off one by one, and a refusal of one does not stop the rest', async () => {
  const order: string[] = []
  const list = async () => ({ ok: true, value: { entries: [], gaps: [] } })
  const setStartup = async (id: string, _wish: unknown, ack: boolean) => {
    order.push(`${id} ${ack}`)
    return id === 'b' ? { ok: false, error: 'Wpis się zmienił.' } : made
  }
  const disableTask = async (id: string, ack: boolean) => (order.push(`${id} ${ack}`), Promise.reject(new Error('Nie odpowiada.')))
  vi.stubGlobal('window', { rs: { slow: { changes: list, startup: list, tasks: list, services: list, setStartup, disableTask } } })
  const startup = (id: string, warning?: string): Starter => ({ kind: 'startup', how: 'plik', entry: { id, name: id, protected: warning ? { id: 'argus', warning } : null } as StartupEntry })
  const told: [string, Switched][] = []
  await switchOffAll([startup('a', 'Wentylatory.'), startup('b'), { kind: 'task', how: 'plik', entry: { id: 'z', name: 'z', protected: null } as TaskEntry }], (id, r) => told.push([id, r]))
  expect(order).toEqual(['a true', 'b false', 'z false'])
  expect(told.map(([id, r]) => [id, r.changeId, r.text])).toEqual([['a', 'c1', 'Wyłączono „A” z autostartu.'], ['b', null, 'Wpis się zmienił.'], ['z', null, 'Nie odpowiada.']])
})

it('a browser that does not open its page by itself: the address is said and can be copied', async () => {
  const open = vi.fn(async (page: boolean) => ({ ok: true, value: { page, address: 'chrome://extensions' } }))
  vi.stubGlobal('window', { rs: { slow: { openAddons: () => open(false) } } })
  await openAddons('chrome:Default:a', 'Chrome')
  expect(useToasts.getState().toasts).toMatchObject([{ text: 'Chrome jest otwarty. Wklej w pasku adresu: chrome://extensions', action: { label: 'Kopiuj' } }])
  useToasts.setState({ toasts: [] })
  vi.stubGlobal('window', { rs: { slow: { openAddons: () => open(true) } } })
  await openAddons('edge:Default:a', 'Edge')
  expect(useToasts.getState().toasts).toEqual([])
})

it('a recording kept while „Nagrywanie” is open needs no message over its buttons', async () => {
  let kept: (s: SavedRecording) => void = () => undefined
  vi.stubGlobal('window', { rs: { slow: { onRecorder: () => undefined, recorder: async () => null, recordings: async () => [], onRecording: (cb: typeof kept) => void (kept = cb) } } })
  watchRecorder()
  const saved: SavedRecording = { id: 'n1', at: 1, seconds: 120, moments: [] }
  useToasts.setState({ toasts: [] })
  go('slow')
  useSlow.setState({ tab: 'recording' })
  kept(saved)
  expect(useToasts.getState().toasts).toEqual([])
  expect(useSlow.getState().recording).toBe('n1')
  // Anywhere else it is the only word of it.
  useSlow.setState({ tab: 'startup' })
  kept(saved)
  go('todo')
  useSlow.setState({ tab: 'recording' })
  kept({ ...saved, id: 'n2' })
  expect(useToasts.getState().toasts).toHaveLength(2)
})

describe('what Windows is still looking for', () => {
  const settings = (o: Partial<SystemSettings>): Outcome<SystemSettings> => ({ ok: true, value: { plans: [], mode: null, displays: [], hibernation: null, wake: null, wakeReading: null, gaps: [], ...o } })
  const wake = (armed: boolean) => [{ id: 'X', name: 'Mysz', model: null, armed }]
  const seen = () => useSlow.getState().read.system.data
  let leave: () => void
  beforeEach(() => void (leave = watched('system', 'changes')))
  afterEach(() => leave())
  const stub = (system: (n?: number) => Promise<unknown>, changes?: (n?: number) => Promise<unknown>): void => void vi.stubGlobal('window', { rs: { slow: { system, changes } } })

  it('the devices come after the rest, with the number of that question, and nobody waits for them', async () => {
    const asked: unknown[] = []
    let found: (r: unknown) => void = () => undefined
    stub(async (n) => {
      asked.push(n)
      if (!n) return settings({ wakeReading: 4 })
      if (n === 4) return settings({ wakeReading: 5 })
      return new Promise((r) => (found = r))
    })
    await load('system')
    expect(seen()).toMatchObject({ plans: [], wake: null, gaps: [] })
    await vi.waitFor(() => expect(asked).toEqual([undefined, 4, 5]))
    found(settings({ wake: wake(true) }))
    await vi.waitFor(() => expect(seen()).toMatchObject({ wake: wake(true), wakeReading: null }))
    expect(asked).toHaveLength(3)
  })

  it('an answer from before a newer question is dropped, and a failure keeps the rest on view', async () => {
    let old: (r: unknown) => void = () => undefined
    stub(async (n) => (n ? new Promise((r) => (old = r)) : settings({ wakeReading: 1 })))
    await load('system')
    stub(async () => settings({ wake: wake(false) }))
    await load('system')
    old(settings({ wake: wake(true) }))
    await new Promise((r) => setTimeout(r, 5))
    expect(seen()).toMatchObject({ wake: wake(false) })

    stub(async (n) => (n ? { ok: false, error: 'Program pomocniczy nie odpowiedział na czas.' } : settings({ wakeReading: 2 })))
    await load('system')
    await vi.waitFor(() => expect(seen()).toMatchObject({ plans: [], wakeReading: null, gaps: ['Nie udało się odczytać, które urządzenia mogą obudzić komputer. Program pomocniczy nie odpowiedział na czas.'] }))
  })

  it('a list of changes that does not know yet is read again with the number of that question, until it does', async () => {
    vi.useFakeTimers()
    try {
      const c = { ...(made.ok ? made.value : null)!, what: 'wake' as const }
      const waits = { ...c, trouble: 'Windows jeszcze szuka.', reading: true as const }
      const asked: unknown[] = []
      // Every question of its own takes Windows longer than the list waits: only the end of the first one says it.
      stub(async () => settings({}), async (n) => (asked.push(n), { ok: true, value: asked.length > 2 && n === 4 ? { entries: [c], gaps: [] } : { entries: [waits], gaps: [], wakeReading: n ?? asked.length + 3 } }))
      await load('changes')
      await vi.advanceTimersByTimeAsync(20_000)
      expect(asked).toEqual([undefined, 4, 4])
      expect(useSlow.getState().read.changes.data!.entries).toEqual([c])
    } finally {
      vi.useRealTimers()
    }
  })

  it('a tab that is left asks no more, and one that is opened again asks anew', async () => {
    vi.useFakeTimers()
    try {
      const asked: unknown[] = []
      stub(
        async (n) => (asked.push(['system', n]), settings({ wakeReading: n ?? 7 })),
        async (n) => (asked.push(['changes', n]), { ok: true, value: { entries: [{ ...(made.ok ? made.value : null)!, what: 'wake', reading: true }], gaps: [], wakeReading: 5 } })
      )
      leave()
      await load('changes', 'system')
      await vi.advanceTimersByTimeAsync(20_000)
      expect(asked).toEqual([['changes', undefined], ['system', undefined]])
      // Left while the next question was already on its way to be asked.
      leave = watched('changes')
      await load('changes')
      await vi.advanceTimersByTimeAsync(1000)
      leave()
      await vi.advanceTimersByTimeAsync(20_000)
      expect(asked.slice(2)).toEqual([['changes', undefined]])
      leave = watched('changes')
      await load('changes')
      await vi.advanceTimersByTimeAsync(2500)
      expect(asked.slice(3)).toEqual([['changes', undefined], ['changes', 5]])
    } finally {
      vi.useRealTimers()
    }
  })
})
