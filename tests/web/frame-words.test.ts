/** How the game ran, in words (D55): a stutter is told with what was at its limit then, or that nothing was. */
import { describe, expect, it } from 'vitest'
import type { FrameReport, Moment, Stutter } from '@shared/recording'
import type { Recording } from '@shared/slow'
import { framesOf, framesWords, spell, stutterWords } from '../../src/renderer/features/slow/frameWords'

const plain = (s: string): string => s.replace(/\u00a0/g, ' ')
const stutter = (more: Partial<Stutter> = {}): Stutter => ({ from: 107_820, to: 108_000, ms: 180, usual: 16.7, frames: 1, long: false, moment: null, always: [], cardRead: true, ...more })
const moment: Moment = { from: 107_750, to: 108_000, cause: 'procesor', value: 99, usual: 40, device: null, culprits: [{ pid: 9, name: 'kopia', value: 58, usual: 1 }], also: ['dysk'] }
const said = (more: Partial<Stutter> = {}) => {
  const w = stutterWords(stutter(more), 'gra', 120_000)
  return { ...w, title: plain(w.title), when: plain(w.when), text: plain(w.text), more: w.more.map(plain) }
}
const report = (more: Partial<FrameReport> = {}): FrameReport => ({ pid: 7, name: 'gra', rate: 59.9, slowest: 21.4, stutters: [], count: 0, silentMs: null, others: [], ...more })

describe('zacięcie', () => {
  it('mówi, jak długo nie było klatki, i co było wtedy u granicy', () => {
    expect(said({ moment })).toEqual({
      title: '180 ms bez nowej klatki',
      when: '12 s przed zachowaniem',
      text: 'gra: przez 180 ms nie było nowej klatki. Zwykle w tej części nagrania nowa była co 17 ms. W tej samej chwili procesor był zajęty w 99% (zwykle w tym nagraniu 40%).',
      culprit: 'Kto brał wtedy najwięcej: kopia, 58% procesora (zwykle 1%).',
      more: ['W tej samej chwili u granicy były też: dysk.']
    })
  })

  it('gdy nic nie było u granicy, mówi to wprost i nie wskazuje winnego', () => {
    const w = said()
    expect(w.text).toContain('Nic nie było wtedy u granicy (procesor, pamięć, dysk, karta graficzna, sterowniki), więc nagranie nie mówi, skąd ta przerwa.')
    expect(w.culprit).toBeNull()
    expect(w.more).toEqual([])
  })

  it('karty, której nie dało się odczytać, nie nazywa wolną', () => {
    const w = said({ cardRead: false })
    expect(w.text).not.toContain('karta')
    expect(w.more).toEqual(['Karty graficznej nie dało się wtedy odczytać, więc o niej nie wiadomo.'])
  })

  it('to, co było u granicy przez całe nagranie, nie tłumaczy jednej przerwy', () => {
    const w = said({ always: ['karta'] })
    expect(w.text).toContain('Nic więcej nie było wtedy u granicy (procesor, pamięć, dysk, sterowniki)')
    expect(w.more[0]).toBe('Przez większość nagrania u granicy była też: karta graficzna. Samo to nie tłumaczy tej jednej przerwy.')
  })

  it('kilka długich klatek i długa przerwa', () => {
    expect(said({ frames: 3 }).title).toBe('3 długie klatki, najdłuższa 180 ms')
    const long = said({ ms: 3200, long: true })
    expect(long.title).toBe('3,2 s bez nowej klatki')
    expect(long.more).toEqual(['Tak długa przerwa może też być zwykłym wczytywaniem.'])
    expect([999.4, 1000, 16.7].map((n) => plain(spell(n)))).toEqual(['999 ms', '1,0 s', '17 ms'])
  })
})

describe('cała gra', () => {
  it('mówi zwykłe tempo, najwolniejszą setną część i że zacięć nie widać', () => {
    expect(plain(framesWords(report()).summary)).toBe('gra: zwykle 60 klatek na sekundę. Jedna klatka na sto trwała dłużej niż 21 ms. Żadna nie trwała wyraźnie dłużej niż zwykle, więc zacięć nie widać.')
    expect(plain(framesWords(report({ rate: 1, count: 1, stutters: [stutter()] })).summary)).toBe('gra: zwykle 1 klatka na sekundę. Jedna klatka na sto trwała dłużej niż 21 ms.')
  })

  it('mówi, że zacięć było więcej, że obraz stanął na końcu i że na wierzchu był też inny program', () => {
    const notes = framesWords(report({ count: 9, stutters: [stutter()], silentMs: 8000, others: ['czat', 'mapa'] })).notes.map(plain)
    expect(notes[0]).toContain('Zacięć było 9.')
    expect(notes[1]).toContain('Ostatnia klatka jest o 8,0 s wcześniejsza niż koniec nagrania.')
    expect(notes[2]).toContain('czat i mapa')
  })

  it('bez klatek mówi dlaczego, a starsze nagranie nic o nich nie mówi', () => {
    const r = { format: 1, startedAt: 0, markedAt: 0, memoryTotal: 1, cores: 1, gpu: null, processes: {}, samples: [] } as Recording
    expect(framesOf(r)).toBeNull()
    expect(framesOf({ ...r, frames: { rows: [], why: 'Pomocnik jest starszy.' } })).toEqual({ report: null, why: 'Pomocnik jest starszy.' })
    expect(framesOf({ ...r, frames: { rows: [], why: null } })!.why).toContain('Nie wiadomo, jak szła.')
  })
})
