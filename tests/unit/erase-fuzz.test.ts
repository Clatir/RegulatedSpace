/** What the window says after „Usuń trwale” against what is true, while everything around it falls down (docs/kontrakty.md 6). */
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { PutItem, PutResult } from '@shared/quarantine'
import { until, world } from './erase-world'

beforeEach(() => void vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance', 'Date'] }))
afterEach(() => void vi.useRealTimers())

interface Said {
  ok: boolean
  code?: string
  error?: string
  value?: { removed: { files: number; places: number }; refused: PutResult[] }
  waiting?: { id: string }[]
  held?: { id: string; path: string; error: string }[]
  nowhere?: string[]
  unasked?: string[]
}

/** Every sentence and number of one run that is not true. */
async function lies(seed: number, other = false): Promise<string[]> {
  const w = world({ seed, other })
  const stopAt = w.chance(0.15) ? w.r() * 30_000 : -1
  const sets = new Map<string, string>()
  let moved: PutResult[] = []
  let said: Said | undefined
  const work = w.b.together(async (bin) => {
    await w.b.list()
    const put = await bin.put(w.things.map((t, i): PutItem => ({ path: t.path, record: t.disk === 'Z' ? 0 : i + 1, seq: t.disk === 'Z' ? 0 : 1, bytes: t.bytes, files: t.files })), 'Próba')
    if (!put.ok) throw new Error(put.error)
    moved = put.value
    // Every other seed has databases of two files.
    if (seed % 2) w.things.forEach((t, i) => t.id && sets.set(t.id, `${t.disk}${Math.floor(i / 2)}`))
    w.phase.erasing = true
    if (stopAt >= 0) setTimeout(() => void w.b.stop(), stopAt)
    said = (await bin.eraseMoved(moved, { sets })) as Said
    return put
  })
  await until(work)
  const r = said!
  const e = r.error ?? ''
  const ids = moved.map((m) => m.id!)
  const of = (id: string) => w.things.find((t) => t.id === id)!
  const idAt = (path: string) => w.things.find((t) => t.path === path)!.id!
  const claims = new Map<string, string[]>()
  const claim = (id: string, what: string) => claims.set(id, [...(claims.get(id) ?? []), what])
  for (const p of r.value?.refused ?? []) claim(p.id!, 'bin')
  for (const x of [...(r.waiting ?? []), ...(r.held ?? [])]) claim(x.id, 'bin')
  for (const p of r.nowhere ?? []) claim(idAt(p), 'nie wiadomo')
  const rest = r.ok || (/Usunięto trwale: |Z dysk\S* \S+( komputera)? usunięto/.test(e) && !/Pliki wróciły|Część plików została|czy wszystkie pliki wróciły/.test(e)) ? 'gone' : 'home'
  for (const id of ids) if (!claims.has(id)) claim(id, rest)

  const bad: string[] = []
  const wrong = (when: boolean, what: string) => void (when && bad.push(`${seed}: ${what}`))
  for (const [id, all] of claims) wrong(all.length > 1 || (all[0] !== 'nie wiadomo' && all[0] !== of(id).place), `${of(id).path}: ${all.join()}, a naprawdę ${of(id).place}`)
  const gone = ids.filter((id) => of(id).place === 'gone')
  const cut = ids.filter((id) => of(id).place === 'bin' && of(id).partial)
  for (const p of r.unasked ?? []) wrong(gone.includes(idAt(p)), `${p}: nikt o to nie prosił, a zniknęło`)
  const count = /Usunięto trwale: (\d+) \S+ z (\d+)/.exec(e)
  wrong(count !== null && (Number(count[1]) !== [...claims.values()].filter(([c]) => c === 'gone').length || Number(count[2]) !== ids.length), count?.[0] ?? '')
  wrong(e.includes('Nic nie zostało usunięte') && gone.length + cut.length > 0, 'nic nie zostało usunięte')
  wrong(e.includes('Z dysku sieciowego nic nie zniknęło') && [...gone, ...cut].some((id) => of(id).disk === 'Z'), 'z sieci nic nie zniknęło')
  wrong(r.ok && (r.value!.removed.places !== gone.length || r.value!.removed.files !== gone.reduce((n, id) => n + of(id).files, 0)), `usunięte: ${JSON.stringify(r.value?.removed)}`)
  for (const h of r.held ?? []) {
    wrong(h.error.includes('Usuwanie nie doszło do skutku') && of(h.id).partial, `${h.path}: część zniknęła`)
    wrong(h.error.includes('część tej rzeczy mogła') && !of(h.id).dir, `${h.path}: połowa pliku`)
    const mate = /choć plik „(.*?)” z tej samej bazy danych jest na swoim miejscu/.exec(h.error)?.[1]
    const there = mate && w.things.find((t) => t.path.endsWith(`\\${mate}`))!
    wrong(!!there && (there.place !== 'home' || there.cameBackAs !== undefined), `${mate}: nie ma go na swoim miejscu`)
  }
  if (!r.ok && !r.waiting && /Okno zgody|Przerwano/.test(e))
    for (const set of new Set(sets.values())) {
      const mine = ids.filter((id) => sets.get(id) === set)
      const places = new Set(mine.map((id) => of(id).place))
      const told = (r.held ?? []).some((h) => mine.includes(h.id) && h.error.includes('z tej samej bazy')) || mine.some((id) => claims.get(id)![0] === 'nie wiadomo')
      wrong(places.has('home') && places.has('bin') && !told, `${set}: pół bazy bez słowa`)
    }
  return bad
}

it('says nothing that is not true, whatever falls', { timeout: 60_000 }, async () => {
  const bad: string[] = []
  // The last ones: a part came back under another name; a folder of which some files had gone.
  for (const seed of [...Array.from({ length: 600 }, (_, i) => i + 1), 4906, 6589]) bad.push(...(await lies(seed)))
  expect(bad).toEqual([])
})
it('what somebody else has taken out meanwhile does not lie in the quarantine', async () => {
  const bad: string[] = []
  for (const seed of [3, 8, 12, 17, 35, 101]) bad.push(...(await lies(seed, true)))
  expect(bad).toEqual([])
})
