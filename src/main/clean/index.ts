/** `window.rs.clean` (D32–D37): the catalog over the newest scans, the owners open right now, and the cleaning itself. */
import type { Outcome } from '@shared/api'
import { CATALOG } from '@shared/catalog'
import type { CleanCategory, Places } from '@shared/catalog/types'
import type { CleanApi, CleanDone, CleanPlace, CleanRow, CleanSeen, RunningApp } from '@shared/clean'
import type { CommandArgs, HelperReply } from '@shared/protocol'
import type { PutResult } from '@shared/quarantine'
import type { RemoteEngine } from '../scan/engine'

/** The tool of Windows works on the store of components for many minutes. */
const TOOL_MS = 2 * 60 * 60_000
const NO_SCAN = 'Potrzebny jest skan dysku.'
const BY_WINDOWS = 'Ile się zwolni, wiadomo dopiero po sprzątaniu: część tych plików to te same pliki, których używa Windows.'

export interface CleanDeps {
  link: {
    agent(cmd: string, args?: CommandArgs, ms?: number): Promise<HelperReply>
    service(cmd: string, args?: CommandArgs): Promise<HelperReply>
    consent(ticketId: string, summary: string, ms?: number): Promise<HelperReply>
  }
  engine: Pick<RemoteEngine, 'clean'>
  put(reason: string, scanId: string, nodes: number[]): Promise<Outcome<PutResult[]>>
  places: Places
  now(): number
  log(level: 'info' | 'warn' | 'error', msg: string, e?: unknown): void
}

const names = (apps: RunningApp[]): string => [...new Set(apps.map((a) => a.name))].join(', ')

export function createClean(d: CleanDeps): CleanApi {
  /** Who of the owners is open; null = the agent did not say. */
  const open = async (categories: readonly CleanCategory[]): Promise<RunningApp[] | null> => {
    const wanted = [...new Set(categories.flatMap((c) => c.owner))]
    if (!wanted.length) return []
    const r = await d.link.agent('app.list', { names: wanted })
    return r.ok && Array.isArray(r.apps) ? (r.apps as RunningApp[]) : null
  }
  const ofCategory = (c: CleanCategory, apps: RunningApp[] | null): RunningApp[] | null => {
    if (!c.owner.length) return []
    return apps && apps.filter((a) => c.owner.some((o) => o.toLowerCase() === a.name.toLowerCase()))
  }

  const list: CleanApi['list'] = async () => {
    const [disks, apps] = await Promise.all([d.engine.clean(d.places, d.now()), open(CATALOG)])
    const gaps = apps ? [] : ['Nie udało się sprawdzić, które programy są otwarte, dlatego ich pliki zostaną pominięte.']
    const rows = CATALOG.map((category): CleanRow => {
      const found = disks.flatMap((x) => x.found.filter((f) => f.id === category.id))
      const sum = (pick: (f: (typeof found)[number]) => number): number => found.reduce((a, f) => a + pick(f), 0)
      const why = !disks.length ? NO_SCAN : category.how === 'component-cleanup' ? BY_WINDOWS : null
      return { category, bytes: why ? null : sum((f) => f.alloc), files: sum((f) => f.files), places: sum((f) => f.count), tooNew: sum((f) => f.tooNew), left: found.flatMap((f) => f.left), leftCount: sum((f) => f.leftCount), why, running: ofCategory(category, apps) }
    })
    return { ok: true, value: { rows, scannedAt: disks.length ? Math.min(...disks.map((x) => x.at)) : null, gaps } }
  }

  const placesOf = async (id: string): Promise<CleanPlace[]> =>
    (await d.engine.clean(d.places, d.now(), id)).flatMap((x) => x.found.flatMap((f) => f.items.map((i) => ({ scanId: x.scanId, node: i.node, path: i.path, dir: i.dir, bytes: i.alloc, files: i.files }))))

  const move = async (c: CleanCategory, places: CleanPlace[]): Promise<CleanDone> => {
    const done: CleanDone = { id: c.id, moved: { files: 0, bytes: 0 }, refused: [], skipped: null, freed: null }
    for (const scanId of new Set(places.map((p) => p.scanId))) {
      const mine = places.filter((p) => p.scanId === scanId)
      const r = await d.put(`Czyszczenie: ${c.name}`, scanId, mine.map((p) => p.node))
      if (!r.ok) return { ...done, skipped: r.error }
      for (const p of r.value) {
        const place = p.id ? mine.find((m) => m.path === p.path) : undefined
        if (!place) done.refused.push(p)
        else done.moved = { files: done.moved.files + place.files, bytes: done.moved.bytes + place.bytes }
      }
    }
    return done
  }

  const byWindows = async (c: CleanCategory): Promise<CleanDone> => {
    const done: CleanDone = { id: c.id, moved: { files: 0, bytes: 0 }, refused: [], skipped: null, freed: null }
    const t = await d.link.service('clean.ticket', { what: c.how })
    if (!t.ok || typeof t.ticketId !== 'string' || typeof t.summary !== 'string') return { ...done, skipped: t.error ?? 'Nie udało się przygotować sprzątania.' }
    const r = await d.link.consent(t.ticketId, t.summary, TOOL_MS)
    if (!r.ok) return { ...done, skipped: r.error ?? 'Windows nie dokończył sprzątania.' }
    return { ...done, freed: typeof r.freed === 'number' && r.freed >= 0 ? r.freed : null }
  }

  return {
    list,
    places: async (id) => ({ ok: true, value: await placesOf(id) }),
    run: async (seen: CleanSeen[]) => {
      const chosen = seen.map((s) => ({ seen: s, category: CATALOG.find((c) => c.id === s.id)!, places: [] as CleanPlace[] }))
      if (chosen.some((c) => !c.category) || new Set(seen.map((s) => s.id)).size !== seen.length) return { ok: false, code: 'argument', error: 'Nie ma takiej kategorii.' }
      for (const c of chosen) {
        c.places = await placesOf(c.seen.id)
        if (c.category.how === 'component-cleanup') continue
        const files = c.places.reduce((a, p) => a + p.files, 0)
        const bytes = c.places.reduce((a, p) => a + p.bytes, 0)
        if (files !== c.seen.files || bytes !== c.seen.bytes) return { ok: false, code: 'zmienione', error: `Lista „${c.category.name}” zmieniła się od otwarcia tego okna. Nic nie zostało usunięte. Sprawdź ją jeszcze raz.` }
      }
      const out: CleanDone[] = []
      // What asks for Windows' consent comes last, so its window does not hold the rest up.
      for (const c of [...chosen.filter((x) => x.category.how === 'kwarantanna'), ...chosen.filter((x) => x.category.how !== 'kwarantanna')]) {
        // Asked again for each: a browser can be opened while the ones before are being moved.
        const apps = ofCategory(c.category, await open([c.category]))
        if (apps === null || apps.length) {
          out.push({ id: c.category.id, moved: { files: 0, bytes: 0 }, refused: [], skipped: apps ? `Pominięte, bo otwarty jest program: ${names(apps)}.` : 'Pominięte, bo nie udało się sprawdzić, czy program jest otwarty.', freed: null })
          continue
        }
        out.push(c.category.how === 'kwarantanna' ? await move(c.category, c.places) : await byWindows(c.category))
      }
      d.log('info', `czyszczenie: ${out.map((o) => `${o.id} ${o.skipped ? 'pominięte' : 'zrobione'}`).join(', ')}`)
      return { ok: true, value: out }
    },
    close: async (pid, force) => {
      const r = await d.link.agent(force ? 'app.kill' : 'app.close', { pid })
      return r.ok ? { ok: true, value: undefined } : { ok: false, error: r.error ?? 'Nie udało się zamknąć programu.', ...(r.code && { code: r.code }) }
    }
  }
}
