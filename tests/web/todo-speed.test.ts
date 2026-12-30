/** „Szybkość” of „Do zrobienia”: one reading that breaks takes no other with it, and the page says what was not checked. */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { noHistoryWords } from '@shared/diagnosis'
import { loadSpeed, speed, useSpeed } from '../../src/renderer/features/todo/speed'

const ok = (value: unknown) => async () => ({ ok: true, value })
const sick = { id: 'dysk:0', kind: 'dysk', name: 'Dysk X', celsius: null, health: 'zly', detail: 'Zrób kopię.' }
const slow = { boots: ok([]), impact: ok([]), startup: ok({ entries: [], gaps: [] }), sensors: ok([sick]), diagnosis: ok({ displays: [], powerMode: 'zrownowazony', savingPlan: false, onBattery: false, batteries: [], gaps: [] }), troubles: ok({ rows: [], since: 0, partial: [], gaps: [] }), disks: ok([]) }
afterEach(() => vi.unstubAllGlobals())

describe('speed', () => {
  it('stays when any one of the readings breaks', async () => {
    for (const id of Object.keys(slow)) {
      vi.stubGlobal('window', { rs: { slow: { ...slow, [id]: () => Promise.reject(new TypeError('Cannot convert undefined or null to object')) } } })
      const r = await speed()
      expect([id, r.todos.map((t) => t.title)]).toEqual([id, id === 'sensors' ? [] : ['Dysk X zgłasza błąd']])
      expect(r.unchecked).toEqual([expect.stringMatching(/^Nie udało się sprawdzić: [^.]+\. Program napotkał błąd przy tym odczycie\.$/)])
    }
  })

  it('is asked for again at once when something could not be read the last time', async () => {
    let asked = 0
    const works = { ...slow, boots: async () => (asked++, { ok: true, value: [] }) }
    vi.stubGlobal('window', { rs: { slow: { ...works, sensors: async () => ({ ok: false, error: 'Program pomocniczy przestał działać.' }) } } })
    await loadSpeed('ready 0')
    expect(useSpeed.getState().data!.unchecked).toHaveLength(1)
    vi.stubGlobal('window', { rs: { slow: works } })
    await loadSpeed('ready 0')
    expect(useSpeed.getState().data!.unchecked).toEqual([])
    await loadSpeed('ready 0')
    expect(asked).toBe(2)
  })

  it('names the helper in one sentence, which goes whole when the banner says it', () => {
    expect(noHistoryWords('pomocnik').match(/[.!?](\s|$)/g)).toHaveLength(1)
  })

  it('has nothing to add when all was read', async () => {
    vi.stubGlobal('window', { rs: { slow } })
    expect((await speed()).unchecked).toEqual([])
  })
})
