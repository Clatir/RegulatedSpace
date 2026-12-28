/** The one change under way on „Co zamula”: nothing pressed is lost, and nothing is done twice. */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Outcome } from '@shared/api'
import type { Change } from '@shared/slow'
import { change, showAll, undoChange, useSlow } from '../../src/renderer/features/slow/store'
import { pressToast, useToasts } from '../../src/renderer/store/toasts'

const made: Outcome<Change> = { ok: true, value: { id: 'c1', at: 1, what: 'startup', target: 'run-user:A', name: 'A', summary: 'Wyłączono „A” z autostartu.', delayMinutes: null, state: 'active' } }
const entry = { name: 'A', protected: null }

let lists: () => void
const slow = { undo: vi.fn(async (): Promise<Outcome> => ({ ok: true, value: undefined })) }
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
    change(entry, async () => made)
    await vi.waitFor(() => expect(useToasts.getState().toasts).toHaveLength(1))
    expect(useSlow.getState().busy).toBe(true)
    pressToast(useToasts.getState().toasts[0]!.id)
    await vi.waitFor(() => expect(slow.undo).toHaveBeenCalledExactlyOnceWith('c1'))
    await settled()
  })

  it('„Cofnij” pressed during another change waits for its turn', async () => {
    let answer: (r: Outcome<Change>) => void = () => undefined
    change(entry, () => new Promise((r) => (answer = r)))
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
    change(entry, run)
    await vi.waitFor(() => expect(useSlow.getState().warn).not.toBeNull())
    useSlow.getState().warn!.go()
    expect(useSlow.getState().warn).toBeNull()
    await vi.waitFor(() => expect(run.mock.calls).toEqual([[false], [true]]))
    await settled()
  })

  it('a second click of a button does nothing', async () => {
    const run = vi.fn(async () => made)
    change(entry, run)
    change(entry, run)
    await settled()
    expect(run).toHaveBeenCalledTimes(1)
  })
})

it('„Pokaż wszystkie” of one tab leaves the filters of the others', () => {
  useSlow.setState({ filters: { services: 'windows', tasksAtStart: true, tasksOfWindows: false } })
  showAll('startup')
  expect(useSlow.getState().filters).toEqual({ services: 'windows', tasksAtStart: true, tasksOfWindows: false })
  showAll('tasks')
  expect(useSlow.getState().filters).toEqual({ services: 'windows', tasksAtStart: false, tasksOfWindows: true })
})
