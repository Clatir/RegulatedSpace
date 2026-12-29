/** How the game ran, in words (D55): a stutter is told with what was at its limit then, or that nothing was. */
import { describe, expect, it } from 'vitest'
import type { FrameReport, Moment, Stutter } from '@shared/recording'
import type { Recording } from '@shared/slow'
import { framesOf, framesWords, spell, stutterCount, stutterWords } from '../../src/renderer/features/slow/frameWords'

const plain = (s: string): string => s.replace(/\u00a0/g, ' ')
const stutter = (more: Partial<Stutter> = {}): Stutter => ({ from: 107_820, to: 108_000, ms: 180, usual: 16.7, frames: 1, open: false, left: false, long: false, lost: false, moment: null, always: [], cardRead: true, ...more })
const moment: Moment = { from: 107_750, to: 108_000, cause: 'procesor', value: 99, usual: 40, device: null, culprits: [{ pid: 9, name: 'kopia', value: 58, usual: 1 }], also: ['dysk'] }
const said = (more: Partial<Stutter> = {}) => {
  const w = stutterWords(stutter(more), 'gra', 120_000)
  return { ...w, title: plain(w.title), when: plain(w.when), text: plain(w.text), more: w.more.map(plain) }
}
const report = (more: Partial<FrameReport> = {}): FrameReport => ({ pid: 7, name: 'gra', rate: 59.9, rates: null, slowest: 21.4, stutters: [], count: 0, silentMs: null, leftMs: null, unmeasuredMs: 0, blankMs: 0, others: [], ...more })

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
    expect(long.more).toEqual(['Tak długa przerwa może też być zwykłym wczytywaniem albo postojem programu, który rysuje tylko wtedy, gdy coś się zmienia.'])
    expect([999.4, 1000, 16.7].map((n) => plain(spell(n)))).toEqual(['999 ms', '1,0 s', '17 ms'])
  })
})

describe('zacięcie, którego końca nie widać', () => {
  it('w chwili skrótu: trwało co najmniej tyle, nigdy więcej, niż wiadomo', () => {
    const w = said({ from: 112_040, to: 120_000, ms: 7960, open: true, long: true })
    expect(w).toMatchObject({ title: 'Co najmniej 7,9 s bez nowej klatki', when: 'trwało w chwili zachowania' })
    expect(w.text).toContain('gra: przez co najmniej 7,9 s nie było nowej klatki, a gdy naciśnięto skrót, obraz nadal stał.')
    expect(said({ frames: 2, ms: 2999, open: true, to: 120_000 }).title).toBe('2 długie klatki, najdłuższa co najmniej 2,9 s')
    // One that ended a moment after the shortcut was going on too, and its whole length is known.
    expect(said({ from: 117_000, to: 120_400, ms: 3400 })).toMatchObject({ title: '3,4 s bez nowej klatki', when: 'trwało w chwili zachowania' })
  })

  it('przed zejściem gry z wierzchu', () => {
    const w = said({ from: 100_000, to: 104_000, ms: 4000, open: true, left: true })
    expect(w.when).toBe('16 s przed zachowaniem')
    expect(w.text).toContain('gra: przez co najmniej 4,0 s nie było nowej klatki, a potem na wierzchu było już co innego.')
  })

  it('gdy pomiar się przerwał albo usługa nie odpowiedziała: co było dalej, nie wiadomo', () => {
    const w = said({ from: 107_000, to: 117_000, ms: 10_000, open: true })
    expect(w.text).toContain('gra: przez co najmniej 10,0 s nie było nowej klatki, a co było dalej, nie wiadomo.')
    expect(w.text).not.toContain('na wierzchu')
  })

  it('w chwili, z której Windows zgubił dane, może być tylko śladem po nich', () => {
    expect(said({ lost: true }).more).toEqual(['Windows zgubił wtedy część danych o klatkach, więc to może być ślad po nich, a nie zacięcie.'])
  })
})

describe('cała gra', () => {
  it('mówi zwykłe tempo, najwolniejszą setną część i że zacięć nie widać', () => {
    expect(plain(framesWords(report()).summary)).toBe('gra: zwykle 60 klatek na sekundę. Jedna klatka na sto trwała dłużej niż 21 ms. Żadna nie trwała wyraźnie dłużej niż zwykle, więc zacięć nie widać.')
    expect(plain(framesWords(report({ rate: 0.4 })).summary)).toContain('gra: zwykle mniej niż jedna klatka na sekundę.')
    expect(plain(framesWords(report({ rate: 1, count: 1, stutters: [stutter()] })).summary)).toBe('gra: zwykle 1 klatka na sekundę. Jedna klatka na sto trwała dłużej niż 21 ms.')
  })

  it('przy dwóch tempach podaje oba, bo środek mówiłby tylko o jednym', () => {
    expect(plain(framesWords(report({ rate: 30, rates: [30, 144] })).summary)).toContain('gra: tempo się zmieniało, zwykle od 30 do 144 klatek na sekundę. Jedna klatka na sto')
    expect(plain(framesWords(report({ rate: 1, rates: [1, 22] })).summary)).toContain('zwykle od 1 do 22 klatek na sekundę.')
  })

  it('mówi o czasie z grą na wierzchu, z którego nie ma klatek ani powodu', () => {
    const w = framesWords(report({ blankMs: 6020, unmeasuredMs: 6020 }))
    expect(w.notes.map(plain)[0]).toBe('Przez 6,0 s, gdy gra była na wierzchu, nie przyszła żadna klatka i nie wiadomo dlaczego: obraz mógł wtedy stać.')
    expect(w.summary).not.toContain('nie widać')
    expect(framesWords(report({ unmeasuredMs: 6020 })).notes.join()).not.toContain('6,0')
  })

  it('mówi, że zacięć było więcej, że obraz stanął na końcu i że na wierzchu był też inny program', () => {
    const notes = framesWords(report({ count: 9, stutters: [stutter()], silentMs: 8000, others: ['czat', 'mapa'] })).notes.map(plain)
    expect(notes[0]).toContain('Zacięć było 9.')
    expect(notes[1]).toBe('Z ostatnich 8,0 s nie ma żadnej klatki i nie wiadomo dlaczego: obraz mógł stać albo klatki nie zdążyły dotrzeć do programu.')
    expect(notes[2]).toContain('czat i mapa')
    expect(framesWords(report({ leftMs: 9000 })).notes.map(plain)[0]).toBe('Przez ostatnie 9,0 s nagrania na wierzchu było co innego, więc tej części opis nie obejmuje.')
  })

  it('nie mówi, że zacięć nie widać, gdy nie wszystko widział', () => {
    for (const [f, end] of [[report({ silentMs: 900 }), 'Czy były zacięcia, nie wiadomo.'], [report({ unmeasuredMs: 12_000 }), 'W tym, co udało się zmierzyć, żadna nie trwała wyraźnie dłużej niż zwykle.']] as const) {
      expect(framesWords(f).summary).not.toContain('nie widać')
      expect(plain(framesWords(f).summary).endsWith(end), end).toBe(true)
    }
    expect([undefined, null, 0, 1, 3].map((stutters) => stutterCount({ stutters })?.replace(/\u00a0/g, ' ') ?? null)).toEqual([null, 'zacięcia: nie wiadomo', 'bez zacięć', '1 zacięcie', '3 zacięcia'])
  })

  it('mówi, że liczba klatek może obejmować te od karty', () => {
    expect(framesWords(report()).notes.at(-1)).toBe('Liczba klatek na sekundę może obejmować też te, które dorabia karta graficzna, jeśli gra z tego korzysta.')
  })

  it('bez klatek mówi dlaczego, a starsze nagranie nic o nich nie mówi', () => {
    const r = { format: 1, startedAt: 0, markedAt: 0, memoryTotal: 1, cores: 1, gpu: null, processes: {}, samples: [] } as Recording
    expect(framesOf(r)).toBeNull()
    expect(framesOf({ ...r, frames: { rows: [], why: 'Pomocnik jest starszy.' } })).toEqual({ report: null, why: 'Pomocnik jest starszy.' })
    expect(framesOf({ ...r, frames: { rows: [], why: null } })!.why).toContain('Nie wiadomo, jak szła.')
  })
})
