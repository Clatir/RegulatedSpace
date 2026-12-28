import { z } from 'zod'
import { CH, type Channel } from '@shared/channels'
import { KEEP_REASONS } from '@shared/programs'
import type { BinFeature, ProgramsFeature } from '../features'
import type { Handle } from './handle'

export interface BinIpcDeps {
  handle: Handle
  send: (channel: Channel, payload: unknown) => void
  bin: BinFeature
  programs: ProgramsFeature
}

const ScanId = z.string().regex(/^[A-Za-z0-9_-][A-Za-z0-9._-]{0,127}$/)
const Nodes = z.array(z.number().int().min(1)).min(1).max(100_000)
const Ids = z.array(z.string().regex(/^[A-Za-z0-9-]{1,64}$/)).min(1).max(100_000)
const Count = z.number().int().min(0)
const Totals = z.strictObject({ files: Count, bytes: Count })
const Measured = z.array(z.strictObject({ path: z.string().min(4).max(32767), record: Count, seq: Count, bytes: Count, files: Count, stamp: z.string().max(200).optional() })).min(1).max(1000)
const ProgramId = z.string().min(1).max(1024)

export function registerBin(d: BinIpcDeps): void {
  const { bin, programs } = d
  d.handle(CH.binList, z.tuple([]), () => bin.list())
  d.handle(CH.binPut, z.tuple([ScanId, Nodes]), (id, nodes) => bin.put(id, nodes))
  d.handle(CH.binPutMeasured, z.tuple([Measured, z.string().min(1).max(200)]), (items, reason) => bin.putMeasured(items, reason))
  d.handle(CH.binRestore, z.tuple([Ids]), (ids) => bin.restore(ids))
  d.handle(CH.binPurge, z.tuple([Ids, Totals]), (ids, seen) => bin.purge(ids, seen))
  d.handle(CH.binErase, z.tuple([ScanId, Nodes, Totals]), (id, nodes, seen) => bin.erase(id, nodes, seen))
  d.handle(CH.binJournal, z.tuple([z.strictObject({ offset: Count, limit: z.number().int().min(1).max(500) })]), (o) => bin.journal(o))
  d.handle(CH.programsList, z.tuple([]), () => programs.list())
  d.handle(CH.programsKeep, z.tuple([ProgramId, z.enum(KEEP_REASONS).nullable()]), (id, reason) => programs.keep(id, reason))
  d.handle(CH.programsUninstall, z.tuple([ProgramId]), (id) => programs.uninstall(id))
  d.handle(CH.programsLeftovers, z.tuple([ProgramId]), (id) => programs.leftovers(id))
  d.handle(CH.binStop, z.tuple([]), () => bin.stop())
  bin.onChange(() => d.send(CH.binChanged, null))
  bin.onProgress((p) => d.send(CH.binProgress, p))
}
