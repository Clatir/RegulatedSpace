/** `window.rs.clean` (D32–D37): the catalog over the newest scans, the owners open right now, and the cleaning itself. */
import type { Outcome } from '@shared/api'
import { STOPPED } from '@shared/bin'
import { CATALOG } from '@shared/catalog'
import type { CleanCategory, Places } from '@shared/catalog/types'
import type { CleanApi, CleanDone, CleanPlace, CleanRow, CleanSeen, LeftWhy, RunningApp } from '@shared/clean'
import type { CommandArgs, HelperReply } from '@shared/protocol'
import type { PutResult } from '@shared/quarantine'
import type { Busy } from '../features'
import type { CleanDisk, RemoteEngine } from '../scan/engine'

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
  /** The computer does not fall asleep while this goes on. */
  awake<T>(work: () => Promise<T>): Promise<T>
  log(level: 'info' | 'warn' | 'error', msg: string, e?: unknown): void
}

const NO_ACCOUNT = 'Nie udało się ustalić, który Kosz należy do Twojego konta.'
/** Windows removes these whole, so one thing to be left alone in them stops the rest. */
const HELD: Record<LeftWhy, string> = {
  'nie ruszać': 'jest tam coś oznaczonego „nie ruszać”',
  chmura: 'są tam pliki z chmury',
  kod: 'jest tam repozytorium z kodem',
  nieodczytane: 'części nie udało się odczytać, więc nie wiadomo, co by zniknęło',
  dowiązanie: 'to dowiązanie do innego miejsca'
}

const NOTHING = { moved: { files: 0, bytes: 0 }, ids: [], refused: [], freed: null }

const names = (apps: RunningApp[]): string => [...new Set(apps.map((a) => a.name))].join(', ')

export function createClean(d: CleanDeps): CleanApi & { busy(): Busy | null } {
  let working = false
  /** The user's account, told by the agent beside the open programs; null = nie wiadomo. */
  let sid: string | null = null
  const scanned = (only?: string): Promise<CleanDisk[]> => d.engine.clean({ ...d.places, sid }, d.now(), only)

  /** Who of the owners is open; null = the agent did not say. */
  const open = async (categories: readonly CleanCategory[]): Promise<RunningApp[] | null> => {
    const wanted = [...new Set(categories.flatMap((c) => c.owner))]
    if (!wanted.length) return []
    const r = await d.link.agent('app.list', { names: wanted })
    if (r.ok && typeof r.account === 'string') sid = r.account
    return r.ok && Array.isArray(r.apps) ? (r.apps as RunningApp[]) : null
  }
  const ofCategory = (c: CleanCategory, apps: RunningApp[] | null): RunningApp[] | null => {
    if (!c.owner.length) return []
    return apps && apps.filter((a) => c.owner.some((o) => o.toLowerCase() === a.name.toLowerCase()))
  }

  const list: CleanApi['list'] = async () => {
    const apps = await open(CATALOG)
    const disks = await scanned()
    const gaps = apps ? [] : ['Nie udało się sprawdzić, które programy są otwarte, dlatego ich pliki zostaną pominięte.']
    const rows = CATALOG.map((category): CleanRow => {
      const found = disks.flatMap((x) => x.found.filter((f) => f.id === category.id))
      const sum = (pick: (f: (typeof found)[number]) => number): number => found.reduce((a, f) => a + pick(f), 0)
      const why = !disks.length ? NO_SCAN : category.how === 'component-cleanup' ? BY_WINDOWS : category.how === 'recycle-bin' && !sid ? NO_ACCOUNT : null
      return { category, bytes: why ? null : sum((f) => f.alloc), files: sum((f) => f.files), places: sum((f) => f.count), tooNew: sum((f) => f.tooNew), left: found.flatMap((f) => f.left), leftCount: sum((f) => f.leftCount), why, running: ofCategory(category, apps) }
    })
    return { ok: true, value: { rows, scannedAt: disks.length ? Math.min(...disks.map((x) => x.at)) : null, gaps } }
  }

  const placesIn = (disks: CleanDisk[]): CleanPlace[] =>
    disks.flatMap((x) => x.found.flatMap((f) => f.items.map((i) => ({ scanId: x.scanId, node: i.node, path: i.path, dir: i.dir, bytes: i.alloc, files: i.files }))))

  const move = async (c: CleanCategory, places: CleanPlace[]): Promise<CleanDone> => {
    const done: CleanDone = { id: c.id, moved: { files: 0, bytes: 0 }, ids: [], refused: [], skipped: null, freed: null }
    for (const scanId of new Set(places.map((p) => p.scanId))) {
      const mine = places.filter((p) => p.scanId === scanId)
      const r = await d.put(`Czyszczenie: ${c.name}`, scanId, mine.map((p) => p.node))
      if (!r.ok) return { ...done, skipped: r.error }
      for (const p of r.value) {
        const place = p.id ? mine.find((m) => m.path === p.path) : undefined
        if (p.id) done.ids.push(p.id)
        // One that changed on its way lies there too, but its numbers are no longer these.
        if (!place || p.error) done.refused.push(p)
        else done.moved = { files: done.moved.files + place.files, bytes: done.moved.bytes + place.bytes }
      }
    }
    return done
  }

  const byWindows = async (c: CleanCategory, disks: CleanDisk[]): Promise<CleanDone> => {
    const done: CleanDone = { id: c.id, moved: { files: 0, bytes: 0 }, ids: [], refused: [], skipped: null, freed: null }
    let bins: { letter: string; seenAt: number }[] | null = null
    if (c.how !== 'component-cleanup') {
      const held = disks.flatMap((x) => x.found.flatMap((f) => f.left))[0]
      if (held) return { ...done, skipped: `Pominięte, bo ${HELD[held.why]}: ${held.path}` }
      const full = disks.filter((x) => x.letter && x.found.some((f) => f.items.length))
      if (!full.length) return { ...done, skipped: 'Pominięte, bo w ostatnim skanie nic tu nie było.' }
      if (c.how === 'recycle-bin') {
        bins = full.map((x) => ({ letter: x.letter!, seenAt: x.startedAt }))
        // Asked before the consent: rs-admin checks the same again after it.
        const same = await d.link.agent('bin.check', { bins })
        if (!same.ok) return { ...done, skipped: same.error ?? 'Nie udało się sprawdzić, czy Kosz się nie zmienił.' }
      }
    }
    const t = await d.link.service('clean.ticket', { what: c.how, ...(bins && { bins }) })
    if (!t.ok || typeof t.ticketId !== 'string' || typeof t.summary !== 'string') return { ...done, skipped: t.error ?? 'Nie udało się przygotować sprzątania.' }
    const r = await d.link.consent(t.ticketId, t.summary, TOOL_MS)
    if (!r.ok) return { ...done, skipped: r.error ?? 'Windows nie dokończył sprzątania.' }
    // A failed question takes only the number away, not the cleaning.
    const won = await d.link.service('clean.result', { ticketId: t.ticketId })
    return { ...done, freed: won.ok && typeof won.freed === 'number' && won.freed >= 0 ? won.freed : null }
  }

  /** Two cleanings at once would count each other's files. */
  const alone = async (work: () => Promise<Outcome<CleanDone[]>>): Promise<Outcome<CleanDone[]>> => {
    if (working) return { ok: false, code: 'zajete', error: 'Czyszczenie już trwa. Poczekaj, aż się skończy.' }
    working = true
    try {
      return await d.awake(work)
    } finally {
      working = false
    }
  }

  return {
    list,
    places: async (id) => ({ ok: true, value: placesIn(await scanned(id)) }),
    busy: () => (working ? { what: 'Trwa czyszczenie.', loss: 'To, co już zostało sprzątnięte, zostanie sprzątnięte. Reszta zostanie na swoim miejscu.' } : null),
    run: (seen: CleanSeen[]) => alone(async () => {
      const chosen = seen.map((s) => ({ seen: s, category: CATALOG.find((c) => c.id === s.id)!, places: [] as CleanPlace[], disks: [] as CleanDisk[] }))
      if (chosen.some((c) => !c.category) || new Set(seen.map((s) => s.id)).size !== seen.length) return { ok: false, code: 'argument', error: 'Nie ma takiej kategorii.' }
      for (const c of chosen) {
        c.disks = await scanned(c.seen.id)
        c.places = placesIn(c.disks)
        if (c.category.how === 'component-cleanup') continue
        const files = c.places.reduce((a, p) => a + p.files, 0)
        const bytes = c.places.reduce((a, p) => a + p.bytes, 0)
        if (files !== c.seen.files || bytes !== c.seen.bytes) return { ok: false, code: 'zmienione', error: `Lista „${c.category.name}” zmieniła się od otwarcia tego okna. Nic nie zostało usunięte. Sprawdź ją jeszcze raz.` }
      }
      const out: CleanDone[] = []
      let stopped = false
      // What asks for Windows' consent comes last, so its window does not hold the rest up.
      for (const c of [...chosen.filter((x) => x.category.how === 'kwarantanna'), ...chosen.filter((x) => x.category.how !== 'kwarantanna')]) {
        if (stopped) {
          out.push({ ...NOTHING, id: c.category.id, skipped: 'Przerwano, zanim przyszła na to kolej.' })
          continue
        }
        // Asked again for each: a browser can be opened while the ones before are being moved.
        const apps = ofCategory(c.category, await open([c.category]))
        if (apps === null || apps.length) {
          out.push({ id: c.category.id, moved: { files: 0, bytes: 0 }, ids: [], refused: [], skipped: apps ? `Pominięte, bo otwarty jest program: ${names(apps)}.` : 'Pominięte, bo nie udało się sprawdzić, czy program jest otwarty.', freed: null })
          continue
        }
        const done = c.category.how === 'kwarantanna' ? await move(c.category, c.places) : await byWindows(c.category, c.disks)
        stopped = done.refused.some((p) => p.code === STOPPED)
        out.push(done)
      }
      d.log('info', `czyszczenie: ${out.map((o) => `${o.id} ${o.skipped ? 'pominięte' : 'zrobione'}`).join(', ')}`)
      return { ok: true, value: out }
    }),
    close: async ({ pid, born }, force) => {
      const r = await d.link.agent(force ? 'app.kill' : 'app.close', { pid, born })
      return r.ok ? { ok: true, value: undefined } : { ok: false, error: r.error ?? 'Nie udało się zamknąć programu.', ...(r.code && { code: r.code }) }
    }
  }
}
