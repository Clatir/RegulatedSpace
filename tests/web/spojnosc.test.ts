// @vitest-environment jsdom
/** What one screen says or does that another one does differently: the same thing has one word and one behaviour. */
import { act, createElement as h, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { NodeRow } from '@shared/api'
import type { Relocated } from '@shared/files'
import type { TaskEntry } from '@shared/slow'
import { DoublesDialog } from '../../src/renderer/features/doubles/DoublesDialog'
import { askDoubles, useDoubles } from '../../src/renderer/features/doubles/store'
import { RemoveDialog } from '../../src/renderer/features/scan/RemoveDialog'
import { useDisk } from '../../src/renderer/features/scan/store'
import type { JournalEntry, QuarantineItem } from '@shared/quarantine'
import { MoveDialog } from '../../src/renderer/features/move/MoveDialog'
import { MoveStrip } from '../../src/renderer/features/move/MoveStrip'
import { startMove, useMove } from '../../src/renderer/features/move/store'
import { BinProgress } from '../../src/renderer/features/quarantine/BinProgress'
import { ContentTab } from '../../src/renderer/features/quarantine/ContentTab'
import { QuarantinePage } from '../../src/renderer/features/quarantine/QuarantinePage'
import { OldPage } from '../../src/renderer/features/old/OldPage'
import { reloadScans, reloadVolumes } from '../../src/renderer/features/scan/store'
import { JournalTab } from '../../src/renderer/features/quarantine/JournalTab'
import { useBin } from '../../src/renderer/features/quarantine/store'
import { ConfirmDialog, DoneDialog } from '../../src/renderer/features/clean/Dialogs'
import { askClean, useClean } from '../../src/renderer/features/clean/store'
import { FinishedDialog } from '../../src/renderer/features/programs/Dialogs'
import { usePrograms } from '../../src/renderer/features/programs/store'
import { useSlow } from '../../src/renderer/features/slow/store'
import { TasksTab } from '../../src/renderer/features/slow/TasksTab'
import { useApp } from '../../src/renderer/store/app'
import { go, useNav } from '../../src/renderer/store/nav'
import { useToasts } from '../../src/renderer/store/toasts'

const world = globalThis as unknown as Record<string, unknown>
world.IS_REACT_ACT_ENVIRONMENT = true
world.ResizeObserver = class {
  observe(): void {}
  disconnect(): void {}
}

const off = () => (): void => undefined
/** Every question that a test does not answer fails, as it does without a helper. */
const rest = (known: Record<string, unknown> = {}): object => new Proxy(known, { get: (t, k) => t[String(k)] ?? (String(k).startsWith('on') ? off : async () => ({ ok: false, error: 'brak' })) })
const answers = (known: Record<string, object> = {}): void => {
  world.rs = new Proxy(known, { get: (t, k) => (t[String(k)] ??= rest()) })
}

let root: Root
let host: HTMLElement
const settle = (ms = 20): Promise<void> => act(async () => void (await new Promise((r) => setTimeout(r, ms))))
const at = (id: string): HTMLElement | null => document.querySelector(`[data-testid="${id}"]`)
const plain = (el: Element | null | undefined): string => el!.textContent!.replaceAll('\u00a0', ' ')
const click = (el: HTMLElement | null): Promise<void> => act(async () => el!.click())
const show = async (node: ReactNode): Promise<void> => {
  await act(async () => root.render(node))
  await settle()
}

beforeEach(() => {
  answers()
  host = document.body.appendChild(document.createElement('main'))
  host.tabIndex = -1
  root = createRoot(host)
})
afterEach(async () => {
  await act(async () => root.unmount())
  document.body.innerHTML = ''
  useToasts.setState({ toasts: [] })
})

const item = (id: string, path: string): QuarantineItem => ({ id, path, bytes: 4096, files: 1, dir: false, movedAt: 1, expired: false, reason: 'Usunięte z ekranu „Dysk”' })

describe('czekanie na pomocnika', () => {
  it('ma zdanie i działające „Przerwij” także przy jednej rzeczy i po wcześniejszym kliknięciu', async () => {
    const stop = vi.fn(async () => undefined)
    answers({ bin: rest({ stop }) })
    const note = 'Pomocnik przerwał pracę. Trwa sprawdzanie, co już zostało zrobione.'
    for (const total of [1, 900]) {
      useBin.setState({ progress: { what: 'przeniesienie', done: 0, total } })
      await show(h(BinProgress, { or: 'przeniesienie' }))
      if (total > 1) await click(at('bin-stop'))
      await act(async () => useBin.setState({ progress: { what: 'przeniesienie', done: 0, total, note } }))
      expect(plain(at('bin-progress'))).toContain(note)
      stop.mockClear()
      await click(at('bin-stop'))
      expect(stop, String(total)).toHaveBeenCalledTimes(1)
      await act(async () => useBin.setState({ progress: null }))
    }
  })

  it('przy przenoszeniu na inny dysk ma je i okno, i pasek, także po wcześniejszym „Przerwij”', async () => {
    const stop = vi.fn(async () => undefined)
    const row = { id: 3, name: 'Filmy', path: 'C:\\Users\\Test\\Filmy', alloc: 4096 } as NodeRow
    const note = 'Pomocnik przerwał pracę. Trwa sprawdzanie, co już zostało zrobione.'
    for (const [view, hidden] of [[MoveDialog, false], [MoveStrip, true]] as const) {
      let over = (o: object): void => void o
      answers({ files: rest({ stop, move: () => new Promise((r) => (over = r)), left: async () => ({ ok: true, value: [] }) }) })
      useMove.setState({ asked: { scanId: 'C', row }, folder: 'D:\\', going: null, done: null, error: null, notes: [] })
      const work = startMove()
      await act(async () => useMove.setState({ hidden, stopping: true, progress: { name: 'Filmy', phase: 'quarantine', done: 0, total: 0 } }))
      await show(h(view))
      const halt = (): HTMLButtonElement => Array.from(document.querySelectorAll('button')).find((b) => /^Przer/.test(b.textContent!))!
      expect(halt().disabled).toBe(true)
      expect(at('move-looking')).toBeNull()
      await act(async () => useBin.setState({ progress: { what: 'przeniesienie', done: 0, total: 1, note } }))
      expect(plain(at('move-looking'))).toBe(note)
      expect([halt().disabled, halt().textContent]).toEqual([false, 'Przerwij'])
      stop.mockClear()
      await click(halt())
      expect(stop).toHaveBeenCalledTimes(1)
      // Of somebody else's work on the quarantine the move says nothing while it copies.
      await act(async () => useMove.setState({ stopping: false, progress: { name: 'Filmy', phase: 'copy', done: 1, total: 2 } }))
      expect(at('move-looking')).toBeNull()
      await act(async () => {
        useBin.setState({ progress: null })
        over({ ok: false, error: 'Przerwano.' })
        await work
      })
    }
    useMove.setState({ asked: null, folder: null, going: null, done: null, error: null, progress: null, hidden: false })
  })
})

describe('kwarantanna', () => {
  afterEach(() => useBin.setState({ items: null, error: null, gaps: [] }))

  it('po „Przywróć” fokus zostaje w tabeli, choć przycisk zniknął z pozycją', async () => {
    answers({ bin: rest({ restore: async () => ({ ok: true, value: [{ id: 'q1' }] }) }) })
    useBin.setState({ items: [item('q1', 'C:\\a'), item('q2', 'C:\\b')] })
    await show(h(ContentTab))
    await click(at('bin-table')!.querySelector<HTMLElement>('[data-testid="table-row"]'))
    const back = at('row-restore')!
    back.focus()
    await click(back)
    await act(async () => useBin.setState({ items: [item('q2', 'C:\\b')] }))
    await settle()
    expect(document.activeElement).toBe(at('bin-table'))
  })

  it('zmianę z dziennika cofa się w „Zmianach”, więc tam prowadzi przycisk', async () => {
    const entry: JournalEntry = { id: 'j1', at: 1, what: 'zmiana', summary: 'Wyłączono „A” z autostartu.', path: null, files: 0, bytes: 0, ok: true, undo: { kind: 'zmiana', id: 'c1' } }
    answers({ bin: rest({ journal: async () => ({ ok: true, value: { rows: [entry], total: 1 } }) }) })
    useSlow.setState({ tab: 'startup' })
    await show(h(JournalTab))
    await click(at('journal-table')!.querySelector<HTMLElement>('[data-testid="table-row"]'))
    await click(Array.from(at('journal-details')!.querySelectorAll('button')).find((b) => b.textContent === 'Przejdź do „Zmian”')!)
    expect([useNav.getState().page, useSlow.getState().tab]).toEqual(['slow', 'changes'])
    go('todo')
  })

  it('usunięcie przerwane w starszej wersji nie ma w Dzienniku liczb, których nikt nie zapisał', async () => {
    // As the service gives a line from before 1.1.5: its numbers were those of the whole thing.
    const entry: JournalEntry = { id: 'j1', at: 1, what: 'usuniecie', summary: 'Nie udało się usunąć.', path: 'C:\\Gry\\Stara gra', files: 0, bytes: 0, ok: false, undo: null, stayed: null }
    answers({ bin: rest({ journal: async () => ({ ok: true, value: { rows: [entry], total: 1 } }) }) })
    await show(h(JournalTab))
    const line = at('journal-table')!.querySelector<HTMLElement>('[data-testid="table-row"]')
    expect(plain(line)).toMatch(/Usunięcie trwałenie wiadomo, ile zniknęło.*Stara granie wiadomonie$/)
    await click(line)
    expect(plain(at('journal-note'))).toBe('Nie wiadomo, ile z tego zniknęło, a ile zostało w kwarantannie.')
    expect(plain(at('journal-details'))).not.toMatch(/0 B|0 plików|nie udało się/)
  })
})

describe('koniec przenoszenia na inny dysk', () => {
  const row = { id: 3, name: 'Filmy', path: 'C:\\Users\\Test\\Filmy', alloc: 4096 } as NodeRow
  const result = (original: Relocated['original']): Relocated => ({ path: row.path, to: 'D:\\Filmy', bytes: 4096, files: 1, shared: false, original, why: null })
  const move = async (page: string, reply: object): Promise<string[]> => {
    answers({ files: rest({ move: async () => reply, left: async () => ({ ok: true, value: [] }) }) })
    useToasts.setState({ toasts: [] })
    useMove.setState({ asked: { scanId: 'C', row }, folder: 'D:\\', going: null, done: null, error: null })
    go(page)
    await act(async () => startMove())
    return useToasts.getState().toasts.map((t) => t.text)
  }
  afterEach(() => {
    useMove.setState({ asked: null, folder: null, done: null, error: null })
    go('todo')
  })

  it('poza „Dyskiem” i „Starymi plikami” mówi dymek, na nich mówi okno', async () => {
    expect(await move('todo', { ok: true, value: result('bin') })).toEqual(['Przeniesiono „Filmy” na inny dysk. Oryginał leży w kwarantannie.'])
    expect(await move('slow', { ok: false, error: 'Brak miejsca.' })).toEqual(['Nie udało się przenieść „Filmy”. Szczegóły są na ekranie „Dysk”.'])
    for (const page of ['disk', 'old']) expect(await move(page, { ok: true, value: result('bin') })).toEqual([])
  })

  it('nie mówi, że oryginał leży w kwarantannie, gdy tam nie leży', async () => {
    expect(await move('todo', { ok: true, value: result('place') })).toEqual(['„Filmy”: kopia gotowa, oryginał został. Szczegóły są na ekranie „Dysk”.'])
  })
})

const file = (o: object = {}): NodeRow => ({ id: 1, name: 'a.bin', path: 'C:\\Users\\Test\\a.bin', dir: false, size: 4096, alloc: 4096, files: 1, mtime: 1, atime: 1, flags: 0, kind: 'inne', otherNames: 0, keep: false, ...o }) as NodeRow
const volume = { letter: 'C', path: 'C:\\', label: '', fs: 'NTFS', serial: 'A', clusterBytes: 4096, totalBytes: 1, kind: 'internal' as const, system: true }
const buttons = (id: string): HTMLButtonElement[] => Array.from(at(id)!.querySelectorAll('button'))

describe('okna przed przeniesieniem', () => {
  afterEach(() => useDisk.setState({ removal: null }))

  it('rzecz o nieznanym losie ma w każdym oknie własny wiersz i nie jest nazwana nieusuniętą', async () => {
    const lost = { path: 'C:\\Users\\Test\\a.bin', code: 'nie-wiadomo', error: 'Pomocnik przestał odpowiadać.' }
    const held = { path: 'C:\\Users\\Test\\b.bin', code: 'uzywane', error: 'Inny program ma to otwarte.' }
    for (const results of [[lost], [lost, held]]) {
      const title = results.length > 1 ? 'Nie wszystko udało się usunąć' : 'Sprawdź, gdzie to teraz leży'
      const check = (dialog: string, list: string): void => {
        expect(at(dialog)!.querySelector('h2')!.textContent, dialog).toBe(title)
        expect(plain(at('unsure-paths')), dialog).toBe(`${lost.path}${lost.error}`)
        expect(plain(at(dialog)), dialog).toContain('Nie wiadomo, czy to leży na swoim miejscu, czy w kwarantannie: 1 pozycja.')
        expect(at(list)?.textContent ?? null, dialog).toBe(results.length > 1 ? `${held.path}${held.error}` : null)
      }
      answers({ bin: rest({ put: async () => ({ ok: true, value: results }), list: async () => ({ ok: false, error: 'brak' }) }), doubles: rest({ last: async () => null, take: async () => ({ ok: true, value: { results, lost: [], removed: null, notRemoved: null } }) }) })
      useDisk.setState({ removal: { scanId: 'C', volume, rows: [file(), file({ id: 2, name: 'b.bin', path: held.path })] } })
      await show(h(RemoveDialog))
      await click(at('remove-move'))
      await settle()
      check('remove-dialog', 'remove-refused')
      const taken = { scanId: 'C', node: 1, alloc: 1, mtime: 1, ctime: 1, kind: 'inne' as const, keep: false, byHand: null, shared: false, away: false }
      askDoubles({ run: 1, files: [lost, held].map((x, id) => ({ ...taken, id, path: x.path })), bytes: 1, disk: 'C:\\' })
      await show(h(DoublesDialog))
      await click(at('doubles-move'))
      await settle()
      check('doubles-dialog', 'doubles-refused')
      await act(async () => useDoubles.setState({ asking: null, step: { at: 'ask' } }))
    }
  })

  it('po nieudanym „Usuń trwale” rzecz o nieznanym losie nie stoi dalej wśród zaznaczonych ze starym rozmiarem', async () => {
    const other = file({ id: 2, name: 'b.bin', path: 'C:\\Users\\Test\\b.bin' })
    for (const code of ['przerwane', 'zgoda']) {
      answers({ bin: rest({ erase: async () => ({ ok: false, code, error: 'Nic nie zostało usunięte.', nowhere: [file().path] }) }) })
      for (const rows of [[file(), other], [file()]]) {
        useDisk.setState({ marked: rows, removal: { scanId: 'C', volume, rows } })
        await show(h(RemoveDialog))
        await click(at('remove-erase'))
        await settle()
        expect(at('remove-paths')?.textContent ?? '', code).not.toContain(file().path)
        expect(!!at('remove-paths'), code).toBe(rows.length > 1)
        expect(at('remove-sum'), code).toBeNull()
        expect(plain(at('unsure-paths')), code).toContain(file().path)
        expect(plain(at('remove-error')), code).toBe('Nic nie zostało usunięte.')
        expect(useDisk.getState().marked.map((m) => m.id), code).toEqual(rows.length > 1 ? [2] : [])
        await act(async () => useDisk.setState({ removal: null }))
      }
    }
  })

  it('gdy nie wiadomo, czy coś zostało usunięte, mówi, że mogło już zniknąć na stałe', async () => {
    for (const unsure of [true, undefined]) {
      answers({ bin: rest({ erase: async () => ({ ok: false, code: 'blad', error: 'Nie wiadomo, czy coś zostało usunięte.', nowhere: [file().path], ...(unsure && { unsure }) }) }) })
      useDisk.setState({ marked: [file()], removal: { scanId: 'C', volume, rows: [file()] } })
      await show(h(RemoveDialog))
      await click(at('remove-erase'))
      await settle()
      expect(plain(at('unsure-paths')).includes('mogło już zostać usunięte na stałe')).toBe(!!unsure)
      await act(async () => useDisk.setState({ removal: null }))
    }
  })

  it('„Anuluj” stoi przy głównym przycisku, jak w każdym innym oknie, a fokus zostaje na głównym', async () => {
    useDisk.setState({ removal: { scanId: 'C', volume, rows: [file()] } })
    await show(h(RemoveDialog))
    const taken = { scanId: 'C', node: 1, path: 'C:\\a', alloc: 1, id: 1, mtime: 1, ctime: 1, kind: 'inne' as const, keep: false, byHand: null, shared: false, away: false }
    for (const [id, main] of [['remove-dialog', 'remove-move'], ['doubles-dialog', 'doubles-move']] as const) {
      if (id === 'doubles-dialog') {
        askDoubles({ run: 1, files: [taken], bytes: 1, disk: 'C:\\' })
        await show(h(DoublesDialog))
      }
      expect(buttons(id)[0]!.textContent).toBe('Anuluj')
      // `mr-auto` would push it to the other end of the window.
      expect(at(id)!.querySelector('button.mr-auto')).toBeNull()
      expect(document.activeElement).toBe(at(main))
    }
  })
})

describe('serwer, który nie podaje, gdzie leżą jego foldery', () => {
  afterEach(() => useDisk.setState({ removal: null }))
  const asked = async (o: object, of: object = {}): Promise<string | null> => {
    // The open question keeps what it was asked with.
    useDisk.setState({ removal: null })
    await show(h(RemoveDialog))
    useDisk.setState({ removal: { scanId: 'N', volume: { ...volume, letter: 'N', path: 'N:\\', kind: 'network', ...of }, rows: [file({ path: 'N:\\Filmy', name: 'Filmy', ...o })] } as never })
    await show(h(RemoveDialog))
    return at('remove-links')?.textContent ?? null
  }
  it('pytanie o folder mówi o tym i o skutku, a przy pliku nie ma o czym', async () => {
    expect(await asked({ dir: true }, { serverLinks: 'unknown' })).toBe('Nie wiadomo, czy są tu skróty serwera do innych miejsc. Program przeniesie taki folder do kwarantanny, ale trwałego usunięcia może odmówić, żeby nie skasować plików z innego miejsca.')
    expect(await asked({}, { serverLinks: 'unknown' })).toBeNull()
    expect(await asked({ dir: true })).toBeNull()
  })
})

describe('„Usuń trwale” jest przy każdym usuwaniu', () => {
  const taken = { scanId: 'C', node: 1, path: 'C:\\Users\\Test\\a.bin', alloc: 2048, id: 1, mtime: 1, ctime: 1, kind: 'inne' as const, keep: false, byHand: null, shared: false, away: false }
  const left = { path: 'C:\\Users\\Test\\AppData\\Gra', why: 'Nazwa programu.', bytes: 2048, files: 3, record: 1, seq: 1 }
  const said = (): string[] => useToasts.getState().toasts.map((t) => t.text.replace(/\u00a0/g, ' '))
  afterEach(() => {
    useToasts.setState({ toasts: [] })
    usePrograms.setState({ finished: null })
    useClean.setState({ finished: null, running: false })
  })

  it('duplikaty: pyta o to samo, co przy kwarantannie, i mówi, ile zniknęło', async () => {
    const take = vi.fn(async () => ({ ok: true, value: { results: [{ path: taken.path, id: 'q1' }], lost: [], removed: { files: 1, bytes: 2048, places: 1 }, notRemoved: null } }))
    answers({ doubles: rest({ take, last: async () => null }) })
    askDoubles({ run: 7, files: [taken], bytes: 2048, disk: 'C:\\' })
    await show(h(DoublesDialog))
    expect(at('doubles-erase')!.textContent).toMatch(/^Usuń trwale: 2,0\sKB$/)
    expect(at('doubles-dialog')!.textContent).toContain('nie da się tego cofnąć')
    await click(at('doubles-erase'))
    await settle()
    expect(take).toHaveBeenCalledWith(7, [1], true)
    expect(said()).toEqual(['Usunięto trwale: 1 plik, 2,0 KB.'])
  })

  it('duplikaty bez zgody Windowsa: okno mówi, gdzie są pliki, i nie ma mowy o kwarantannie', async () => {
    answers({ doubles: rest({ take: async () => ({ ok: true, value: { results: [{ path: taken.path, id: 'q1' }], lost: [], removed: null, notRemoved: 'Nie wyrażono zgody. Pliki wróciły na swoje miejsce.' } }), last: async () => null }) })
    askDoubles({ run: 7, files: [taken], bytes: 2048, disk: 'C:\\' })
    await show(h(DoublesDialog))
    await click(at('doubles-erase'))
    await settle()
    expect(at('doubles-failed')!.textContent).toBe('Nie wyrażono zgody. Pliki wróciły na swoje miejsce.')
    expect(said()).toEqual([])
  })

  it('foldery po odinstalowanym programie', async () => {
    useApp.setState({ settings: { keep: [] } as never })
    const eraseMeasured = vi.fn(async () => ({ ok: true, value: { removed: { files: 3, bytes: 2048, places: 2 }, refused: [] } }))
    answers({ bin: rest({ eraseMeasured }) })
    usePrograms.setState({ finished: { program: { id: 'p', name: 'Gra' } as never, result: { gone: true, launcher: false, leftovers: [left], gaps: [] } } })
    await show(h(FinishedDialog))
    expect((at('leftovers-erase') as HTMLButtonElement).disabled).toBe(true)
    await click(at('leftover')!.querySelector('input'))
    expect(at('leftovers-erase')!.textContent).toMatch(/^Usuń trwale: 2,0\sKB$/)
    await click(at('leftovers-erase'))
    await settle()
    expect(eraseMeasured).toHaveBeenCalledWith([{ path: left.path, record: 1, seq: 1, bytes: 2048, files: 3 }], 'Pozostałość po programie „Gra”')
    expect(at('finished-dialog')).toBeNull()
    expect(said()).toEqual(['Usunięto trwale: 3 pliki, 2,0 KB.'])
  })

  it('foldery po programie usunięte tylko w części: nie ma ich już na liście, bo reszta leży w kwarantannie', async () => {
    useApp.setState({ settings: { keep: [] } as never })
    answers({ bin: rest({ eraseMeasured: async () => ({ ok: false, code: 'czesciowo', error: 'Nie wszystko dało się usunąć. Reszta leży w kwarantannie.' }) }) })
    usePrograms.setState({ finished: { program: { id: 'p', name: 'Gra' } as never, result: { gone: true, launcher: false, leftovers: [left], gaps: [] } } })
    await show(h(FinishedDialog))
    await click(at('leftover')!.querySelector('input'))
    await click(at('leftovers-erase'))
    await settle()
    expect(at('finished-dialog')!.textContent).toContain('Reszta leży w kwarantannie.')
    expect(at('leftover')).toBeNull()
    expect(at('leftovers-erase')).toBeNull()
  })

  it('folder, który przy tym nie dał się ruszyć, zostaje na liście', async () => {
    useApp.setState({ settings: { keep: [] } as never })
    answers({ bin: rest({ eraseMeasured: async () => ({ ok: false, code: 'czesciowo', error: 'Nie wszystko dało się usunąć.', stayed: [left.path] }) }) })
    usePrograms.setState({ finished: { program: { id: 'p', name: 'Gra' } as never, result: { gone: true, launcher: false, leftovers: [left, { ...left, path: `${left.path} 2` }], gaps: [] } } })
    await show(h(FinishedDialog))
    for (const box of Array.from(document.querySelectorAll<HTMLElement>('[data-testid="leftover"] input'))) await click(box)
    await click(at('leftovers-erase'))
    await settle()
    expect(Array.from(document.querySelectorAll('[data-testid="leftover"]'), (l) => l.textContent!.includes(`${left.path} 2`))).toEqual([false])
  })

  it('czyszczenie, które się cofa, mówi, że przywraca, a nie że przenosi', async () => {
    useClean.setState({ running: true, question: { asks: [{ id: 'temp' }], ready: null, error: null, hidden: false, unasked: false, stopping: false }, step: { id: 'temp', what: 'przeniesienie', since: 1 } })
    useBin.setState({ progress: { what: 'przywrocenie', done: 1, total: 5 } })
    await show(h(ConfirmDialog))
    expect(at('clean-progress')!.textContent).toBe('Przywracam pliki na swoje miejsce…')
    useClean.setState({ running: false, question: null, step: null })
    useBin.setState({ progress: null })
  })

  const ready = (o: object) => ({ id: 'temp', bytes: 2048, files: 3, places: 2, disks: ['C:'], where: [{ path: 'C:\\Windows\\Temp', places: 1200, bytes: 2048 }, { path: 'C:\\Temp\\b', places: 1, bytes: 1024 }], items: [], dropped: [], droppedCount: 0, waiting: null, special: 0, skipped: null, ...o })
  const thrown = ready({ id: 'recycle-bin', where: [{ path: 'C:\\$Recycle.Bin\\S-1', places: 1, bytes: 2048 }], places: 1 })
  it('czyszczenie: widać miejsca, a przy samym Koszu jedyny przycisk mówi „Usuń trwale”', async () => {
    const run = vi.fn(async () => ({ ok: true, value: [] }))
    for (const [rows, buttons] of [[[ready({})], ['Usuń trwale: 2,0 KB', 'Wyczyść: 2,0 KB']], [[thrown], ['Usuń trwale: 2,0 KB']], [[ready({}), thrown], ['Usuń trwale: 4,0 KB', 'Wyczyść: 4,0 KB']]] as const) {
      answers({ clean: rest({ measure: async () => ({ ok: true, value: rows }), run }) })
      await show(h(ConfirmDialog))
      await act(async () => askClean(rows.map((r) => ({ id: r.id }))))
      await settle()
      expect(Array.from(at('clean-confirm')!.querySelectorAll('button'), (b) => b.textContent!.replace(/\u00a0/g, ' ')).filter((t) => t !== 'Anuluj')).toEqual(buttons)
      if (rows.some((r) => r.id === 'temp')) expect(plain(at('clean-confirm-where'))).toBe('C:\\Windows\\Temp1 200 rzeczy w tym folderze2,0 KBC:\\Temp\\b1,0 KB')
      if (rows.some((r) => r.id === 'recycle-bin')) expect(at('clean-confirm-gone')!.textContent!.replace(/\u00a0/g, ' ')).toContain('(C:\\$Recycle.Bin\\S-1): 3 pliki, 2,0 KB. Usuwa to Windows')
      await click(at('clean-confirm-erase') ?? at('clean-confirm-go'))
      await settle()
      await show(null)
    }
    expect(run.mock.calls.map((c) => (c as unknown[])[1])).toEqual([true, false, true])
  })
})

describe('powód odmowy', () => {
  const held = { path: 'C:\\Users\\Test\\a.bin', error: 'Plik jest otwarty.', detail: 'gra.exe' }
  const said = 'Plik jest otwarty. Trzyma to program: gra.exe.'
  afterEach(() => {
    useClean.setState({ finished: null })
    usePrograms.setState({ finished: null })
  })

  it('po przeniesieniu duplikatów mówi, który program trzyma plik', async () => {
    answers({ doubles: rest({ take: async () => ({ ok: true, value: { results: [held], lost: [], removed: null, notRemoved: null } }), last: async () => null }) })
    const taken = { scanId: 'C', node: 1, path: held.path, alloc: 1, id: 1, mtime: 1, ctime: 1, kind: 'inne' as const, keep: false, byHand: null, shared: false, away: false }
    askDoubles({ run: 1, files: [taken], bytes: 1, disk: 'C:\\' })
    await show(h(DoublesDialog))
    await click(at('doubles-move'))
    await settle()
    expect(at('doubles-refused')!.textContent).toContain(said)
  })

  it('po czyszczeniu też', async () => {
    useClean.setState({ finished: [{ id: 'temp', moved: { files: 0, bytes: 0 }, removed: { files: 0, bytes: 0, places: 0 }, ids: [], refused: [held], skipped: null, going: null, freed: null, shared: false }] })
    await show(h(DoneDialog))
    expect(at('clean-done-refused')!.textContent).toContain(said)
  })

  it('i przy pozostałościach po odinstalowanym programie', async () => {
    useApp.setState({ settings: { keep: [] } as never })
    answers({ bin: rest({ putMeasured: async () => ({ ok: true, value: [held] }) }) })
    const left = { path: held.path, why: 'Nazwa programu.', bytes: 1, files: 1, record: 1, seq: 1 }
    usePrograms.setState({ finished: { program: { id: 'p', name: 'Gra' } as never, result: { gone: true, launcher: false, leftovers: [left], gaps: [] } } })
    await show(h(FinishedDialog))
    await click(at('leftover')!.querySelector('input'))
    await click(at('leftovers-move'))
    await settle()
    expect(at('leftovers-refused')!.textContent).toContain(said)
  })
})

it('zadanie bez daty nie ma kreski: „nigdy” i „nie odczytano” to jedno „nie wiadomo”', async () => {
  const task = { id: 'z1', name: 'Zadanie', path: '\\Zadanie', enabled: true, running: false, atStart: false, microsoft: false, hidden: false, publisher: null, command: null, program: null, lastRun: null, nextRun: null, protected: null, changeId: null, changeTrouble: false } as unknown as TaskEntry
  answers({ slow: rest({ tasks: async () => ({ ok: true, value: { entries: [task], gaps: [] } }) }) })
  await show(h(TasksTab))
  const row = document.querySelector('[data-testid="table-row"]')!
  expect(Array.from(row.querySelectorAll('[role="gridcell"]'), (c) => c.textContent).slice(-2)).toEqual(['nie wiadomo', 'nie wiadomo'])
})

it('kwarantanna bez pomocnika ma ten sam pasek co inne strony, a nie błąd z „Spróbuj ponownie”', async () => {
  const no = { ok: false as const, code: 'brak', error: 'Pomocnik nie jest zainstalowany.' }
  let installed = false
  answers({ bin: rest({ list: async () => (installed ? { ok: true, value: { items: [], gaps: [] } } : no), journal: async () => (installed ? { ok: true, value: { rows: [], total: 0 } } : no) }) })
  useApp.setState({ helper: { agent: 'running', helper: { state: 'missing' } } as never })
  await show(h(QuarantinePage))
  expect(at('helper-banner-state')!.textContent).toBe('Pomocnik nie jest zainstalowany.')
  expect(at('disk-helper-install')).not.toBeNull()
  const again = (): boolean => Array.from(document.querySelectorAll('button')).some((b) => b.textContent === 'Spróbuj ponownie')
  expect([at('bin-error'), again()]).toEqual([null, false])
  expect(at('bin-content')!.textContent).toBe('Nie wiadomo, co leży w kwarantannie.')
  await act(async () => useBin.setState({ tab: 'journal' }))
  await settle()
  expect(again()).toBe(false)
  expect(at('bin-journal')!.textContent).toBe('Nie wiadomo, co jest w dzienniku.')
  // With the helper both are read by themselves.
  installed = true
  await act(async () => useApp.setState({ helper: { agent: 'running', helper: { state: 'ready' } } as never }))
  await settle()
  expect(at('helper-banner')).toBeNull()
  expect(at('journal-empty')).not.toBeNull()
  await act(async () => useBin.setState({ tab: 'content' }))
  await settle()
  expect(at('bin-empty')).not.toBeNull()
})

it('„Stare pliki” bez listy dysków nie mówią o „tym dysku”', async () => {
  answers({ scan: rest({ volumes: async () => ({ ok: false, error: 'Pomocnik milczy.' }), list: async () => [], silent: async () => [], damaged: async () => [], progress: async () => [] }) })
  await show(h(OldPage))
  await act(async () => void (await Promise.all([reloadVolumes(), reloadScans()])))
  await settle()
  expect(plain(document.querySelector('main'))).toContain('Nie udało się odczytać listy dysków, więc nie wiadomo, co na nich leży.')
  expect(plain(document.querySelector('main'))).not.toContain('Ten dysk nie był jeszcze skanowany')
})
