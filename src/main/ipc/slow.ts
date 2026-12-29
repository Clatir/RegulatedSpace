import { z } from 'zod'
import { CH, type Channel } from '@shared/channels'
import { SETTINGS_PAGES, type SettingsPage } from '@shared/diagnosis'
import type { SlowFeature } from '../features'
import type { Handle } from './handle'

export interface SlowDeps {
  handle: Handle
  send: (channel: Channel, payload: unknown) => void
  slow: SlowFeature
}

/** An entry's id comes from the list; the service looks it up there again, so here only its size matters. */
const EntryId = z.string().min(1).max(2048)
const Process = z.strictObject({ pid: z.number().int().min(1).max(0xffffffff), born: z.string().regex(/^\d{1,20}$/) })
const ChangeId = z.string().regex(/^[A-Za-z0-9-]{1,64}$/)
/** The time of a recording: it names a file. */
const RecordingId = z.string().regex(/^\d{1,16}$/)
const Wish = z.discriminatedUnion('state', [z.strictObject({ state: z.literal('off') }), z.strictObject({ state: z.literal('delay'), minutes: z.number().int().min(1).max(10) })])
const SystemWish = z.discriminatedUnion('what', [
  z.strictObject({ what: z.literal('plan'), plan: z.guid() }),
  z.strictObject({ what: z.literal('mode'), mode: z.enum(['oszczedny', 'zrownowazony', 'wydajny']), source: z.enum(['prad', 'bateria']).nullable() }),
  z.strictObject({ what: z.literal('hibernation'), on: z.boolean() }),
  z.strictObject({ what: z.literal('wake'), device: EntryId, on: z.literal(false) })
])

export function registerSlow(d: SlowDeps): void {
  const s = d.slow
  const none = z.tuple([])
  const reading = z.tuple([z.number().int().positive().optional()])
  d.handle(CH.slowStartup, none, () => s.startup())
  d.handle(CH.slowTasks, none, () => s.tasks())
  d.handle(CH.slowServices, none, () => s.services())
  d.handle(CH.slowAddons, none, () => s.addons())
  d.handle(CH.slowProcesses, z.tuple([z.number().int().min(500).max(5000)]), (ms) => s.processes(ms))
  d.handle(CH.slowSensors, none, () => s.sensors())
  d.handle(CH.slowFacts, none, () => s.facts())
  d.handle(CH.slowBoots, none, () => s.boots())
  d.handle(CH.slowImpact, none, () => s.impact())
  d.handle(CH.slowDelays, none, () => s.delays())
  d.handle(CH.slowDiagnosis, none, () => s.diagnosis())
  d.handle(CH.slowTroubles, none, () => s.troubles())
  d.handle(CH.slowDisks, none, () => s.disks())
  d.handle(CH.slowOpenSettings, z.tuple([z.enum(Object.keys(SETTINGS_PAGES) as [SettingsPage, ...SettingsPage[]])]), (page) => s.openSettings(page))
  d.handle(CH.slowSetStartup, z.tuple([EntryId, Wish, z.boolean()]), (id, wish, ack) => s.setStartup(id, wish, ack))
  d.handle(CH.slowDisableTask, z.tuple([EntryId, z.boolean()]), (id, ack) => s.disableTask(id, ack))
  d.handle(CH.slowSetService, z.tuple([EntryId, z.enum(['delayed', 'manual', 'disabled']), z.boolean(), z.boolean()]), (id, start, stopNow, ack) => s.setService(id, start, stopNow, ack))
  d.handle(CH.slowStopService, z.tuple([EntryId, z.boolean()]), (id, ack) => s.stopService(id, ack))
  d.handle(CH.slowSetAddon, z.tuple([EntryId]), (id) => s.setAddon(id))
  d.handle(CH.slowOpenAddons, z.tuple([EntryId]), (id) => s.openAddons(id))
  d.handle(CH.slowCloseProcess, z.tuple([Process, z.boolean()]), (p, ack) => s.closeProcess(p, ack))
  d.handle(CH.slowKillProcess, z.tuple([Process]), (p) => s.killProcess(p))
  d.handle(CH.slowUndo, z.tuple([ChangeId]), (id) => s.undo(id))
  d.handle(CH.slowChanges, reading, (wakeReading) => s.changes(wakeReading))
  d.handle(CH.slowEffect, z.tuple([ChangeId]), (id) => s.effect(id))
  d.handle(CH.slowSystem, reading, (wakeReading) => s.system(wakeReading))
  d.handle(CH.slowSetSystem, z.tuple([SystemWish]), (wish) => s.setSystem(wish))
  d.handle(CH.slowTryRefresh, z.tuple([EntryId, z.number().int().min(1).max(2000)]), (display, hz) => s.tryRefresh(display, hz))
  d.handle(CH.slowKeepRefresh, none, () => s.keepRefresh())
  d.handle(CH.slowDropRefresh, none, () => s.dropRefresh())
  d.handle(CH.slowBootRun, none, () => s.bootRun())
  d.handle(CH.slowArmBootRun, z.tuple([z.boolean()]), (on) => s.armBootRun(on))
  d.handle(CH.slowRecorder, none, () => s.recorder())
  d.handle(CH.slowRecord, z.tuple([z.boolean()]), (on) => s.record(on))
  d.handle(CH.slowMark, none, () => s.mark())
  d.handle(CH.slowRecordings, none, () => s.recordings())
  d.handle(CH.slowRecording, z.tuple([RecordingId]), (id) => s.recording(id))
  d.handle(CH.slowRemoveRecording, z.tuple([RecordingId]), (id) => s.removeRecording(id))
  s.onRecorder((v) => d.send(CH.slowRecorderChanged, v))
  s.onRecording((v) => d.send(CH.slowRecordingKept, v))
}
