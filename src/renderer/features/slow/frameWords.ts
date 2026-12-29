/** How the game ran, in words (D55). Pure: what was at its limit is told as a coincidence in time, never as a proven cause. */
import { counted, formatNumber } from '@shared/format'
import { findStutters, sawAll, type Cause, type FrameReport, type Stutter } from '@shared/recording'
import type { Recording, SavedRecording } from '@shared/slow'
import { CAUSE, momentWords } from './words'

const NBSP = '\u00a0'
const lower = (s: string): string => s.replace(/^./, (c) => c.toLowerCase())
const and = (words: readonly string[]): string => (words.length > 1 ? `${words.slice(0, -1).join(', ')} i ${words.at(-1)!}` : (words[0] ?? ''))

/** „180 ms”, „3,2 s”. */
export const spell = (ms: number): string => (ms < 1000 ? `${formatNumber(Math.round(ms))}${NBSP}ms` : `${(ms / 1000).toFixed(1).replace('.', ',')}${NBSP}s`)

/** Never more than it was: the end of it is not known. */
const atLeast = (ms: number): string => `co najmniej ${spell(ms < 1000 ? Math.floor(ms) : Math.floor(ms / 100) * 100)}`

/** What the list and the message say of a recording; null = it says nothing about frames. */
export const stutterCount = ({ stutters }: Pick<SavedRecording, 'stutters'>): string | null =>
  stutters === undefined ? null : stutters === null ? 'zacięcia: nie wiadomo' : stutters ? counted(stutters, 'zacięcie', 'zacięcia', 'zacięć') : 'bez zacięć'

export interface StutterText {
  title: string
  when: string
  text: string
  /** Who took what was at its limit; null = nothing was. */
  culprit: string | null
  /** What else is known, or is not. */
  more: string[]
}

const WATCHED: Cause[] = ['procesor', 'pamiec', 'dysk', 'karta', 'sterowniki']

export function stutterWords(s: Stutter, name: string, markedAt: number): StutterText {
  const m = s.moment && momentWords(s.moment, markedAt)
  const more: string[] = []
  if (m?.also) more.push(m.also)
  if (s.always.length) more.push(`Przez większość nagrania u granicy ${s.always.length > 1 || s.always[0] === 'sterowniki' ? 'były też' : s.always[0] === 'pamiec' || s.always[0] === 'karta' ? 'była też' : 'był też'}: ${and(s.always.map((c) => CAUSE[c]))}. Samo to nie tłumaczy tej jednej przerwy.`)
  if (!s.cardRead) more.push('Karty graficznej nie dało się wtedy odczytać, więc o niej nie wiadomo.')
  if (s.lost) more.push('Windows zgubił wtedy część danych o klatkach, więc to może być ślad po nich, a nie zacięcie.')
  if (s.long) more.push('Tak długa przerwa może też być zwykłym wczytywaniem albo postojem programu, który rysuje tylko wtedy, gdy coś się zmienia.')
  const watched = WATCHED.filter((c) => !s.always.includes(c) && (c !== 'karta' || s.cardRead)).map((c) => CAUSE[c])
  const pace = `Zwykle w tej części nagrania nowa była co ${spell(s.usual)}.`
  const long = s.open ? atLeast(s.ms) : spell(s.ms)
  const going = s.to >= markedAt
  const end = !s.open ? '' : going ? ', a gdy naciśnięto skrót, obraz nadal stał' : s.left ? ', a potem na wierzchu było już co innego' : ', a co było dalej, nie wiadomo'
  return {
    title: s.frames === 1 ? `${long.replace(/^c/, 'C')} bez nowej klatki` : `${counted(s.frames, 'długa klatka', 'długie klatki', 'długich klatek')}, najdłuższa ${long}`,
    when: going ? 'trwało w chwili zachowania' : `${formatNumber(Math.max(0, Math.round((markedAt - s.to) / 1000)))}${NBSP}s przed zachowaniem`,
    text: `${name}: przez ${long} nie było nowej klatki${end}. ${pace} ${m ? `W tej samej chwili ${lower(m.text)}` : `${s.always.length ? 'Nic więcej' : 'Nic'} nie było wtedy u granicy (${watched.join(', ')}), więc nagranie nie mówi, skąd ta przerwa.`}`,
    culprit: m?.culprit.replace(/^Winn[yi]: /, 'Kto brał wtedy najwięcej: ') ?? null,
    more
  }
}

export interface FramesText {
  summary: string
  /** Sentences under it, in the order of their weight. */
  notes: string[]
}

export function framesWords(f: FrameReport): FramesText {
  const { rates } = f
  const pace = rates
    ? `tempo się zmieniało, zwykle od ${formatNumber(rates[0])} do ${formatNumber(rates[1])}${NBSP}klatek na sekundę`
    : `zwykle ${f.rate < 0.5 ? 'mniej niż jedna klatka' : counted(Math.round(f.rate), 'klatka', 'klatki', 'klatek')} na sekundę`
  const notes: string[] = []
  if (f.count > f.stutters.length) notes.push(`Zacięć było ${formatNumber(f.count)}. Niżej są ${formatNumber(f.stutters.length)}: najdłuższe i te tuż przed zachowaniem.`)
  if (f.silentMs !== null) notes.push(`Z ostatnich ${spell(f.silentMs)} nie ma żadnej klatki i nie wiadomo dlaczego: obraz mógł stać albo klatki nie zdążyły dotrzeć do programu.`)
  if (f.blankMs) notes.push(`Przez ${spell(f.blankMs)}, gdy gra była na wierzchu, nie przyszła żadna klatka i nie wiadomo dlaczego: obraz mógł wtedy stać.`)
  if (f.leftMs !== null) notes.push(`Przez ostatnie ${spell(f.leftMs)} nagrania na wierzchu było co innego, więc tej części opis nie obejmuje.`)
  if (f.others.length) notes.push(`Na wierzchu były też inne programy: ${and(f.others)}. Ich klatek ten opis nie obejmuje.`)
  notes.push('Liczba klatek na sekundę może obejmować też te, które dorabia karta graficzna, jeśli gra z tego korzysta.')
  const none = f.count
    ? ''
    : sawAll(f)
      ? ' Żadna nie trwała wyraźnie dłużej niż zwykle, więc zacięć nie widać.'
      : f.silentMs !== null
        ? ' Czy były zacięcia, nie wiadomo.'
        : ' W tym, co udało się zmierzyć, żadna nie trwała wyraźnie dłużej niż zwykle.'
  return { summary: `${f.name}: ${pace}. Jedna klatka na sto trwała dłużej niż ${spell(f.slowest)}.${none}`, notes }
}

/** What the recording says about frames; null = it is one without them (older, or they were switched off). */
export function framesOf(r: Recording): { report: FrameReport | null; why: string | null } | null {
  if (!r.frames) return null
  const report = findStutters(r)
  return {
    report,
    why: r.frames.why ?? (report ? null : 'Klatek jest za mało, żeby coś o nich powiedzieć. Żadna gra nie była dość długo na wierzchu albo nie pozwala śledzić swoich klatek, jak niektóre gry z ochroną przed oszustami. Nie wiadomo, jak szła.')
  }
}
