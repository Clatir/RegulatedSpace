import { z } from 'zod'
import { createNews } from '@shared/binNews'
import { PICK_DAYS } from '@shared/catalog'
import { CH, type Channel } from '@shared/channels'
import { MOST_PICKED } from '@shared/clean'
import { KEEP_REASONS } from '@shared/programs'
import type { BinFeature, CleanFeature, FilesFeature, ProgramsFeature } from '../features'
import type { Handle } from './handle'

export interface BinIpcDeps {
  handle: Handle
  send: (channel: Channel, payload: unknown) => void
  bin: BinFeature
  programs: ProgramsFeature
  clean: CleanFeature
  files: FilesFeature
}

const ScanId = z.string().regex(/^[A-Za-z0-9_-][A-Za-z0-9._-]{0,127}$/)
const Nodes = z.array(z.number().int().min(1)).min(1).max(100_000)
const Ids = z.array(z.string().regex(/^[A-Za-z0-9-]{1,64}$/)).min(1).max(200_000)
const Count = z.number().int().min(0)
const Totals = z.strictObject({ files: Count, bytes: Count })
const Days = z.number().int().min(PICK_DAYS.least).max(PICK_DAYS.most)
const CategoryId = z.string().regex(/^[a-z0-9-]{1,64}$/)
const Measured = z.array(z.strictObject({ path: z.string().min(4).max(32767), record: Count, seq: Count, bytes: Count, files: Count, stamp: z.string().max(200).optional(), mtime: Count.optional() })).min(1).max(1000)
const ProgramId = z.string().min(1).max(1024)

export function registerBin(d: BinIpcDeps): void {
  const { bin, programs, clean, files } = d
  const { whole, news } = createNews()
  d.handle(CH.binList, z.tuple([]), async () => whole(await bin.list()))
  d.handle(CH.binPut, z.tuple([ScanId, Nodes]), (id, nodes) => bin.put(id, nodes))
  d.handle(CH.binPutMeasured, z.tuple([Measured, z.string().min(1).max(200)]), (items, reason) => bin.putMeasured(items, reason))
  d.handle(CH.binRestore, z.tuple([Ids, z.array(z.string().max(32767).nullable()).max(200_000).optional()]), (ids, expect) => bin.restore(ids, expect))
  d.handle(CH.binPurge, z.tuple([Ids, Totals.extend({ note: z.string().max(100_000).optional() })]), (ids, seen) => bin.purge(ids, seen))
  d.handle(CH.binErase, z.tuple([ScanId, Nodes, Totals]), (id, nodes, seen) => bin.erase(id, nodes, seen))
  d.handle(CH.binEraseMeasured, z.tuple([Measured, z.string().min(1).max(200)]), (items, reason) => bin.eraseMeasured(items, reason))
  d.handle(CH.binJournal, z.tuple([z.strictObject({ offset: Count, limit: z.number().int().min(1).max(500) })]), (o) => bin.journal(o))
  d.handle(CH.cleanList, z.tuple([Days]), (days) => clean.list(days))
  d.handle(CH.cleanPlaces, z.tuple([CategoryId, Days]), (id, days) => clean.places(id, days))
  d.handle(CH.cleanMeasure, z.tuple([z.array(z.strictObject({ id: CategoryId, only: z.array(z.string().min(4).max(32767)).min(1).max(MOST_PICKED).optional() })).max(100), Days]), (asks, days) => clean.measure(asks, days))
  d.handle(CH.cleanRun, z.tuple([z.array(Totals.extend({ id: CategoryId })).min(1).max(100), z.boolean()]), (seen, forGood) => clean.run(seen, forGood))
  d.handle(CH.cleanCrowds, z.tuple([ScanId]), (id) => clean.crowds(id))
  d.handle(CH.cleanClose, z.tuple([z.strictObject({ pid: z.number().int().min(5), born: z.string().regex(/^\d{1,20}$/), name: z.string().min(1).max(100) }), z.boolean()]), (app, force) => clean.close(app, force))
  d.handle(CH.filesPick, z.tuple([]), () => files.pickFolder())
  d.handle(CH.filesMove, z.tuple([ScanId, z.number().int().min(1), z.string().min(3).max(32767)]), (id, node, folder) => files.move(id, node, folder))
  d.handle(CH.filesCheck, z.tuple([ScanId, z.number().int().min(1), z.string().min(3).max(32767)]), (id, node, folder) => files.check(id, node, folder))
  d.handle(CH.filesStop, z.tuple([]), () => files.stop())
  d.handle(CH.filesLeft, z.tuple([]), () => files.left())
  d.handle(CH.filesPutLeft, z.tuple([z.string().regex(/^[A-Za-z0-9-]{1,64}$/)]), (id) => files.putLeft(id))
  d.handle(CH.filesFree, z.tuple([ScanId, z.number().int().min(1)]), (id, node) => files.free(id, node))
  files.onProgress((p) => d.send(CH.filesProgress, p))
  d.handle(CH.programsList, z.tuple([]), () => programs.list())
  d.handle(CH.programsRecount, z.tuple([]), () => programs.recount())
  d.handle(CH.programsStopWaiting, z.tuple([ProgramId]), (id) => programs.stopWaiting(id))
  programs.onStep((step) => d.send(CH.programsStep, step))
  d.handle(CH.programsKeep, z.tuple([ProgramId, z.enum(KEEP_REASONS).nullable()]), (id, reason) => programs.keep(id, reason))
  d.handle(CH.programsUninstall, z.tuple([ProgramId]), (id) => programs.uninstall(id))
  d.handle(CH.programsLeftovers, z.tuple([ProgramId]), (id) => programs.leftovers(id))
  d.handle(CH.programsUninstallMany, z.tuple([z.array(ProgramId).min(1).max(500)]), (ids) => programs.uninstallMany(ids))
  d.handle(CH.programsStopQueue, z.tuple([]), () => programs.stopQueue())
  d.handle(CH.programsSkipInQueue, z.tuple([]), () => programs.skipInQueue())
  d.handle(CH.programsQueue, z.tuple([]), () => programs.queue())
  programs.onQueue((rows) => d.send(CH.programsQueueChanged, rows))
  d.handle(CH.binStop, z.tuple([]), () => bin.stop())
  clean.onStep((s) => d.send(CH.cleanStep, s))
  bin.onChange((now) => d.send(CH.binChanged, news(now)))
  bin.onProgress((p) => d.send(CH.binProgress, p))
}
