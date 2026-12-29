/** „Co zamula” in the main process: the lists joined with the changes, the measurement around a change, the recording. */
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Settings } from '../../src/shared/api'
import type { HelperEvent, HelperReply } from '../../src/shared/protocol'
import type { Change, ProcessSample, Recording, RecorderState, RecordingFrame } from '../../src/shared/slow'
import { createMeasure, SETTLED_MS } from '../../src/main/slow/measure'
import { createRecorder } from '../../src/main/slow/recorder'
import { createSlowApi } from '../../src/main/slow/service'

let dir: string
beforeEach(() => (dir = mkdtempSync(join(tmpdir(), 'rs-slow-'))))
afterEach(() => rmSync(dir, { recursive: true, force: true }))

const reply = (r: Record<string, unknown>): HelperReply => ({ re: 1, ok: true, ...r })
const no = (code: string, error: string): HelperReply => ({ re: 1, ok: false, code: code as never, error })
const change = (id: string, target: string, extra: Partial<Change> = {}): Change => ({ id, at: 1000, what: 'startup', target, name: target, summary: '', delayMinutes: null, state: 'active', ...extra })
const sample = (at: number, rows: [string, number][] = []): ProcessSample => ({ at, ms: 5000, cpuPercent: 3, memoryUsed: 8e9, memoryTotal: 16e9, rows: rows.map(([name, cpuPercent], i) => ({ pid: i + 1, born: '1', name, program: null, publisher: null, protected: null, unread: false, windows: 0, endable: 'tak', why: null, service: null, services: [], cpuPercent, memoryBytes: 1, readBytesPerSec: 0, writeBytesPerSec: 0 })) })

type Answers = Record<string, HelperReply | ((args: Record<string, unknown>) => HelperReply)>
function api(answers: Answers) {
  const asked: [string, Record<string, unknown> | undefined][] = []
  const ask = (cmd: string, args?: Record<string, unknown>): Promise<HelperReply> => {
    asked.push([cmd, args])
    const a = answers[cmd] ?? no('nieznane', `nie ma ${cmd}`)
    return Promise.resolve(typeof a === 'function' ? a(args ?? {}) : a)
  }
  let lastStart = async (): Promise<number | null> => null
  const s = createSlowApi({
    link: { agent: ask, service: ask, consent: (ticketId, summary) => ask('zgoda', { ticketId, summary }) },
    browsers: () => ({ entries: [], gaps: ['Profil Edge jest zajęty.'] }),
    measure: (take, start) => {
      lastStart = start
      return createMeasure({ file: join(dir, 'pomiary.json'), sample: take, bootedAt: async () => 0, now: () => 5000, log: () => undefined })
    },
    now: () => 5000
  })
  return { s, asked, lastStart: () => lastStart() }
}

describe('lists', () => {
  const entries = [{ id: 'run-user:A', changeId: null, delayMinutes: null }, { id: 'run-user:B', changeId: null, delayMinutes: null }]

  it('an entry knows the change that is in force, not one that was undone', async () => {
    const { s } = api({ 'startup.list': reply({ entries, gaps: [] }), 'changes.list': reply({ entries: [change('c1', 'run-user:A', { delayMinutes: 3 }), change('c2', 'run-user:B', { state: 'undone' })] }) })
    const r = await s.startup()
    expect(r.ok && r.value.entries).toEqual([{ id: 'run-user:A', changeId: 'c1', delayMinutes: 3 }, { id: 'run-user:B', changeId: null, delayMinutes: null }])
  })

  it('what is wrong with a change is said at its entry, not at one that was undone', async () => {
    const { s } = api({ 'startup.list': reply({ entries, gaps: [] }), 'changes.list': reply({ entries: [change('c1', 'run-user:A', { trouble: 'Nie ma już pliku.' }), change('c2', 'run-user:B', { state: 'undone', trouble: 'Stare.' })] }) })
    const r = await s.startup()
    expect(r.ok && r.value.entries.map((e) => e.changeTrouble)).toEqual(['Nie ma już pliku.', undefined])
  })

  it('the devices Windows is still looking for: the list gives the number of that question, and is asked with it', async () => {
    const { s, asked } = api({ 'changes.list': (a) => reply({ entries: [change('c1', 'wake:X', { what: 'wake' })], gaps: [], ...(!a.wakeReading && { wakeReading: 6 }) }) })
    expect(await s.changes()).toMatchObject({ ok: true, value: { wakeReading: 6 } })
    const r = await s.changes(6)
    expect(r.ok && r.value).not.toHaveProperty('wakeReading')
    expect(asked).toEqual([['changes.list', undefined], ['changes.list', { wakeReading: 6 }]])
  })

  it('a service that was only stopped has nothing to undo at its row, and is not measured with the starts of Windows', async () => {
    const boot = (at: number, ms: number) => ({ at, ms, mainMs: null, kind: 'pelny' })
    const { s } = api({
      'services.list': reply({ entries: [{ id: 'service:Test', changeId: null }], gaps: [] }),
      'changes.list': reply({ entries: [change('c2', 'service:Test', { what: 'stop', at: 1500 }), change('c1', 'run-user:A')], gaps: [] }),
      'boot.history': reply({ rows: [boot(800, 60_000), boot(900, 60_000), boot(1600, 40_000), boot(1700, 40_000)] })
    })
    const r = await s.services()
    expect(r.ok && r.value.entries).toEqual([{ id: 'service:Test', changeId: null }])
    expect(await s.effect('c1')).toMatchObject({ ok: true, value: { boot: { verdict: 'lepiej', together: [] } } })
  })

  it('without the helper the list stays; when the helper fails, the list says what is not known', async () => {
    const missing = api({ 'startup.list': reply({ entries, gaps: [] }), 'changes.list': no('brak', 'Nie ma pomocnika.') })
    // The changes made before the helper was removed are still in force: nobody knows whose an entry is.
    expect(await missing.s.startup()).toMatchObject({ ok: true, value: { gaps: [], changesUnknown: 'Nie ma pomocnika.' } })
    const broken = api({ 'startup.list': reply({ entries, gaps: ['Coś.'] }), 'changes.list': no('blad', 'Dziennik jest zajęty.') })
    expect(await broken.s.startup()).toMatchObject({ ok: true, value: { gaps: ['Coś.', 'Nie wiadomo, które wpisy zmienił RegulatedSpace. Dziennik jest zajęty.'], changesUnknown: 'Dziennik jest zajęty.' } })
  })

  it('add-ons of the browsers stay when Explorer’s cannot be read', async () => {
    const { s } = api({ 'addons.list': no('blad', 'Rejestr nie odpowiada.') })
    expect(await s.addons()).toEqual({ ok: true, value: { entries: [], gaps: ['Profil Edge jest zajęty.', 'Rejestr nie odpowiada.'] } })
  })

  it('a disk keeps the reason only while nobody knows its temperature', async () => {
    const row = (id: string, celsius: number | null, detail: string) => ({ id, kind: 'dysk', name: id, celsius, health: null, detail })
    const { s } = api({
      'sensors.read': reply({ rows: [row('dysk:0', null, 'Brak danych.'), row('dysk:1', 40, ''), row('dysk:2', null, 'Brak danych.')] }),
      'disks.health': reply({ rows: [{ id: 'dysk:0', celsius: 35, health: 'dobry', detail: '' }, { id: 'dysk:1', celsius: 41, health: 'uwaga', detail: 'Zużyte 92% zapisu.' }] })
    })
    const r = await s.sensors()
    expect(r.ok && r.value.map((x) => [x.celsius, x.health, x.detail])).toEqual([[35, 'dobry', ''], [40, 'uwaga', 'Zużyte 92% zapisu.'], [null, null, 'Brak danych.']])
  })
})

describe('changes', () => {
  it('sends only the id and the wish, and a warning comes back as it is', async () => {
    const { s, asked } = api({ 'startup.set': (a) => (a.ack ? reply({ change: change('c1', 'run-user:A') }) : no('ostrzezenie', 'OneDrive przestanie działać.')), 'processes.sample': reply({ ...sample(1100) }) })
    expect(await s.setStartup('run-user:A', { state: 'delay', minutes: 3 }, false)).toEqual({ ok: false, code: 'ostrzezenie', error: 'OneDrive przestanie działać.' })
    expect(await s.setStartup('run-user:A', { state: 'delay', minutes: 3 }, true)).toMatchObject({ ok: true, value: { id: 'c1' } })
    expect(asked.filter(([c]) => c === 'startup.set').map(([, a]) => a)).toEqual([{ target: 'run-user:A', state: 'delay', minutes: 3, ack: false }, { target: 'run-user:A', state: 'delay', minutes: 3, ack: true }])
    await vi.waitFor(async () => expect(await s.effect('c1')).toMatchObject({ ok: false }))
  })

  it('a change with a consent happens after it, and not at all without it', async () => {
    const prepared = reply({ ticketId: 't1', summary: 'Usługa „Test”: start ręczny', changeId: 'c7' })
    const list = reply({ entries: [change('c7', 'service:Test', { what: 'service' })] })
    const yes = api({ 'service.set': prepared, zgoda: reply({}), 'changes.list': list, 'processes.sample': reply({ ...sample(1100) }), 'change.undo': reply({ ticketId: 't2', summary: 'Cofnij', changeId: 'c7' }) })
    expect(await yes.s.setService('service:Test', 'manual', false, true)).toMatchObject({ ok: true, value: { id: 'c7' } })
    expect(yes.asked).toContainEqual(['service.set', { target: 'service:Test', start: 'manual', stopNow: false, ack: true }])
    expect(yes.asked).toContainEqual(['zgoda', { ticketId: 't1', summary: 'Usługa „Test”: start ręczny' }])
    expect(await yes.s.undo('c7')).toEqual({ ok: true, value: { trouble: null } })
    expect(yes.asked).toContainEqual(['zgoda', { ticketId: 't2', summary: 'Cofnij' }])
    const refused = api({ 'service.set': prepared, zgoda: no('zgoda', 'Okno zgody zostało odrzucone.'), 'changes.list': list, 'change.undo': prepared })
    expect(await refused.s.setService('service:Test', 'manual', false, true)).toEqual({ ok: false, code: 'zgoda', error: 'Okno zgody zostało odrzucone.' })
    expect(await refused.s.undo('c7')).toMatchObject({ ok: false, code: 'zgoda' })
    // Said to be done, but the list does not have it: never „done”.
    const lost = api({ 'service.set': prepared, zgoda: reply({}), 'changes.list': reply({ entries: [] }) })
    expect(await lost.s.setService('service:Test', 'manual', false, true)).toMatchObject({ ok: false })
  })

  it('a change that happened though its list cannot be read is said to have happened, and „before” is measured', async () => {
    const prepared = reply({ ticketId: 't1', summary: 'Usługa „Test”: start ręczny', changeId: 'c7' })
    const unseen = api({ 'service.set': prepared, zgoda: reply({}), 'changes.list': no('blad', 'Dziennik jest zajęty.'), 'processes.sample': reply({ ...sample(1100) }) })
    expect(await unseen.s.setService('service:Test', 'manual', false, true)).toMatchObject({ ok: false, error: expect.stringMatching(/^Windows wprowadził zmianę, ale nie udało się odczytać listy zmian\. Dziennik jest zajęty\./) })
    await vi.waitFor(() => expect(JSON.parse(readFileSync(join(dir, 'pomiary.json'), 'utf8')).c7).toMatchObject({ at: 5000, before: { at: 1100 } }))
  })

  it('taken back, but not as before: the sentence of the list comes along, and so does a list that does not read', async () => {
    const undone = change('c7', 'service:Test', { state: 'undone', trouble: 'Usługa „Test” nie ruszyła.' })
    expect(await api({ 'change.undo': reply({}), 'changes.list': reply({ entries: [undone] }) }).s.undo('c7')).toEqual({ ok: true, value: { trouble: 'Usługa „Test” nie ruszyła.' } })
    expect(await api({ 'change.undo': reply({}), 'changes.list': no('blad', 'Dziennik jest zajęty.') }).s.undo('c7')).toEqual({ ok: true, value: { trouble: 'Nie udało się sprawdzić, czy wszystko jest jak przedtem. Dziennik jest zajęty.' } })
  })

  it('a browser is opened in the profile of the add-on, and says whether it came to the page', async () => {
    const { s, asked } = api({ 'addon.open': reply({ page: false, address: 'chrome://extensions' }) })
    expect(await s.openAddons('chrome:Profile 1:abc')).toEqual({ ok: true, value: { page: false, address: 'chrome://extensions' } })
    expect(asked).toEqual([['addon.open', { where: 'chrome', profile: 'Profile 1' }]])
  })

  it('a protected service is stopped only after Windows’ consent, and its entry then says what became of it', async () => {
    const ticket = reply({ ticketId: 't1', summary: 'Zatrzymaj usługę „Test”.', changeId: 'c9' })
    const after = (...entries: Change[]) => api({ 'service.stop': ticket, zgoda: reply({}), 'changes.list': reply({ entries, gaps: [] }) })
    const entry = (extra: Partial<Change> = {}) => change('c9', 'service:Test', { what: 'stop', ...extra })
    const older = change('c8', 'service:Test', { what: 'stop' })
    const stopped = after(entry(), older)
    expect(await stopped.s.stopService('service:Test', true)).toEqual({ ok: true, value: { running: false, trouble: null, changeId: 'c9' } })
    expect(stopped.asked).toEqual([['service.stop', { target: 'service:Test', ack: true }], ['zgoda', { ticketId: 't1', summary: 'Zatrzymaj usługę „Test”.' }], ['changes.list', undefined]])
    expect(await after(entry({ trouble: 'Usługa nadal działa.' })).s.stopService('service:Test', true)).toEqual({ ok: true, value: { running: true, trouble: 'Usługa nadal działa.', changeId: 'c9' } })
    // It had stopped by itself before the yes: no entry, nothing to undo.
    expect(await after(older).s.stopService('service:Test', true)).toEqual({ ok: true, value: { running: false, trouble: null, changeId: null } })
    const again = 'Usługa znowu działa, więc nie ma czego cofać.'
    expect(await after(entry({ state: 'changed-elsewhere', trouble: again })).s.stopService('service:Test', true)).toEqual({ ok: true, value: { running: false, trouble: again, changeId: null } })
    const refused = api({ 'service.stop': ticket, zgoda: no('zgoda', 'Nie wyrażono zgody.') })
    expect(await refused.s.stopService('service:Test', true)).toEqual({ ok: false, code: 'zgoda', error: 'Nie wyrażono zgody.' })
    expect(await api({ 'service.stop': ticket, zgoda: reply({}), 'changes.list': no('blad', 'Nie odpowiada.') }).s.stopService('service:Test', true)).toEqual({ ok: false, error: 'Usługa już nie działa, ale nie udało się odczytać listy zmian. Nie odpowiada. Gdy lista da się odczytać, zobacz w zakładce „Zmiany”, czy jest co cofnąć.' })
    // Without a ticket the answer itself is the result, and nobody is asked.
    const plain = api({ 'service.stop': reply({ running: true, trouble: 'Zależy od niej: Skaner.', change: null }) })
    expect(await plain.s.stopService('service:Test', false)).toEqual({ ok: true, value: { running: true, trouble: 'Zależy od niej: Skaner.', changeId: null } })
    const down = api({ 'service.stop': reply({ running: false, trouble: null, change: change('c8', 'service:Test', { what: 'stop' }) }) })
    expect(await down.s.stopService('service:Test', false)).toEqual({ ok: true, value: { running: false, trouble: null, changeId: 'c8' } })
    expect(plain.asked).toEqual([['service.stop', { target: 'service:Test', ack: false }]])
  })

  it('a program is asked to close with the very answer to its warning', async () => {
    const { s, asked } = api({ 'process.close': reply({ closed: true }) })
    for (const ack of [false, true]) expect(await s.closeProcess({ pid: 7, born: '123' }, ack)).toEqual({ ok: true, value: { closed: true } })
    expect(asked).toEqual([false, true].map((ack) => ['process.close', { pid: 7, born: '123', ack }]))
  })

  it('a process the account has no right to is ended after a consent; a refusal of ours asks nobody', async () => {
    const p = { pid: 7, born: '123' }
    const admin = api({ 'process.kill': no('uprawnienia', 'Prawa administratora.'), 'process.ticket': reply({ ticketId: 't1', summary: 'Zakończ „a.exe”' }), zgoda: reply({}) })
    expect(await admin.s.killProcess(p)).toEqual({ ok: true, value: undefined })
    expect(admin.asked.map(([c]) => c)).toEqual(['process.kill', 'process.ticket', 'zgoda'])
    const guarded = api({ 'process.kill': no('odmowa', 'Program chroniony.') })
    expect(await guarded.s.killProcess(p)).toMatchObject({ ok: false, code: 'odmowa' })
    expect(guarded.asked.map(([c]) => c)).toEqual(['process.kill'])
  })

  it('the last start is the one in Windows’ own log, also when it was a fast one', async () => {
    const boot = (at: number, kind: string) => ({ at, ms: 30_000, mainMs: null, kind })
    expect(await api({ 'boot.history': reply({ rows: [boot(100, 'pelny'), boot(900, 'szybki')] }) }).lastStart()).toBe(900)
    expect(await api({ 'boot.history': reply({ rows: [] }) }).lastStart()).toBeNull()
    expect(await api({ 'boot.history': no('blad', 'Dziennik wyłączony.') }).lastStart()).toBeNull()
  })

  it('without measured starts the effect says nothing', async () => {
    const { s } = api({ 'changes.list': reply({ entries: [change('c1', 'run-user:A')] }), 'boot.history': no('blad', 'Dziennik wyłączony.') })
    expect(await s.effect('c1')).toMatchObject({ ok: true, value: { boot: { verdict: 'za-malo', before: null, after: null }, bootError: 'Dziennik wyłączony.', before: null, after: null } })
  })
})

describe('the quiet moment before and after', () => {
  const measureWith = (o: { bootedAt: number; now: number; samples: ProcessSample[] }) =>
    createMeasure({ file: join(dir, 'p.json'), sample: () => Promise.resolve({ ok: true, value: o.samples.shift() ?? sample(o.now) }), bootedAt: async () => o.bootedAt, now: () => o.now, log: () => undefined })

  it('„after” waits for a start of Windows and for the end of its own work', async () => {
    const before = measureWith({ bootedAt: 0, now: 2000, samples: [sample(2000)] })
    await before.changed('c1', 1000)
    await before.catchUp()
    expect(before.of('c1')).toMatchObject({ before: { at: 2000, disturbed: null }, after: null })
    before.dispose()
    const early = measureWith({ bootedAt: 5000, now: 5000 + SETTLED_MS - 1, samples: [] })
    await early.catchUp()
    expect(early.of('c1').after).toBeNull()
    early.dispose()
    const later = measureWith({ bootedAt: 5000, now: 5000 + SETTLED_MS, samples: [sample(9000, [['gra', 60]])] })
    await later.catchUp()
    expect(later.of('c1').after).toMatchObject({ at: 9000, disturbed: 'gra' })
    later.dispose()
    // A busy moment is measured again until a quiet one comes.
    const quiet = measureWith({ bootedAt: 5000, now: 5000 + 2 * SETTLED_MS, samples: [sample(12000, [['gra', 2]])] })
    await quiet.catchUp()
    expect(quiet.of('c1').after).toMatchObject({ at: 12000, disturbed: null })
    quiet.dispose()
  })

  it('a damaged file starts anew', () => {
    writeFileSync(join(dir, 'p.json'), '{"c1": 7')
    expect(measureWith({ bootedAt: 0, now: 0, samples: [] }).of('c1')).toEqual({ before: null, after: null })
    // What it held is not thrown away.
    expect(readFileSync(join(dir, 'p.uszkodzone.json'), 'utf8')).toBe('{"c1": 7')
  })

  it('a file held by another program is not taken for empty: nothing is written over it, and it reads again later', async () => {
    const first = measureWith({ bootedAt: 0, now: 2000, samples: [sample(2000)] })
    await first.changed('c1', 1000)
    const whole = readFileSync(join(dir, 'p.json'), 'utf8')
    rmSync(join(dir, 'p.json'))
    // A folder in its place refuses the reading the same way on every system.
    mkdirSync(join(dir, 'p.json'))
    const m = measureWith({ bootedAt: 0, now: 3000, samples: [sample(3000)] })
    await m.changed('c2', 3000)
    expect(m.of('c1').before).toBeNull()
    rmSync(join(dir, 'p.json'), { recursive: true })
    writeFileSync(join(dir, 'p.json'), whole)
    expect(m.of('c1').before).toMatchObject({ at: 2000 })
    await m.changed('c3', 4000)
    expect(Object.keys(JSON.parse(readFileSync(join(dir, 'p.json'), 'utf8')) as object)).toEqual(['c1', 'c3'])
  })
})

describe('recording', () => {
  const rec = (): Recording => ({
    format: 1, startedAt: 0, markedAt: 4000, memoryTotal: 16e9, cores: 2, gpu: null, processes: { 7: 'gra', 9: 'kopia' },
    samples: Array.from({ length: 16 }, (_, i) => ({ t: i * 250, late: 0, cpu: i > 11 ? [100, 100] : [10, 10], interrupts: 0, memoryUsed: 8e9, hardFaults: 0, disks: [], gpuBusy: null, gpuMemoryUsed: null, top: [[7, 5, 1e9, 0, 0, 0, -1], ...(i > 11 ? [[9, 90, 1e8, 0, 0, 0, -1] as Recording['samples'][number]['top'][number]] : [])] }))
  })
  function recorder(o: { free?: boolean; start?: HelperReply; mark?: HelperReply; samples?: number; frames?: boolean; rows?: RecordingFrame[] } = {}) {
    let settings: Settings = { updates: { enabled: true }, keep: [], recording: { shortcut: 'Ctrl+Shift+F9' }, frames: { enabled: o.frames ?? true }, zoom: 1, programs: { months: 6, keep: {} } }
    const sent: [string, unknown][] = []
    const listeners = new Set<(s: Settings) => void>()
    const shortcuts = new Map<string, () => void>()
    let gone: () => void = () => undefined
    let event: (e: HelperEvent) => void = () => undefined
    const beep = vi.fn()
    let clock = 1000
    const r = createRecorder({
      dir: join(dir, 'recordings'),
      agent: (cmd, args) => {
        sent.push([cmd, args])
        if (cmd === 'rec.start' && o.start) return Promise.resolve(o.start)
        if (cmd === 'rec.mark' && o.mark) return Promise.resolve(o.mark)
        if (cmd === 'rec.mark') writeFileSync(String(args!.out), JSON.stringify({ ...rec(), samples: rec().samples.slice(0, o.samples), ...(o.rows && { frames: { rows: o.rows, why: null } }) }))
        return Promise.resolve(reply({}))
      },
      onGone: (cb) => ((gone = cb), () => undefined),
      onEvent: (cb) => ((event = cb), () => undefined),
      settings: { get: () => settings, onChange: (cb) => (listeners.add(cb), () => listeners.delete(cb)) },
      shortcuts: { register: (a, cb) => (o.free === false ? false : (shortcuts.set(a, cb), true)), unregister: (a) => void shortcuts.delete(a) },
      beep,
      log: () => undefined,
      now: () => (clock += 10)
    })
    return { r, shortcuts, beep, sent, gone: () => gone(), event: (e: HelperEvent) => event(e), set: (shortcut: string) => ((settings = { ...settings, recording: { shortcut } }), listeners.forEach((cb) => cb(settings))) }
  }

  it('holds the shortcut only while recording, and follows its change', async () => {
    const { r, shortcuts, set } = recorder()
    expect([...shortcuts.keys()]).toEqual([])
    expect(r.busy()).toBeNull()
    await r.record(true)
    expect(r.busy()).toMatchObject({ what: 'Trwa nagrywanie zacięć.' })
    expect([...shortcuts.keys()]).toEqual(['Ctrl+Shift+F9'])
    set('Alt+Shift+R')
    expect([...shortcuts.keys()]).toEqual(['Alt+Shift+R'])
    await r.record(false)
    expect([...shortcuts.keys()]).toEqual([])
  })

  it('the shortcut keeps the recording and names the culprit; two presses at once are one', async () => {
    const { r, shortcuts, beep } = recorder()
    const kept = vi.fn()
    r.onRecording(kept)
    await r.record(true)
    shortcuts.get('Ctrl+Shift+F9')!()
    await r.mark()
    expect(kept).toHaveBeenCalledTimes(1)
    expect(beep).toHaveBeenCalledTimes(1)
    const [saved] = await r.recordings()
    expect(saved!.moments[0]).toMatchObject({ cause: 'procesor', culprits: [{ name: 'kopia' }] })
    expect((await r.recorder()).on).toBe(true)
    await r.removeRecording(saved!.id)
    expect(readdirSync(join(dir, 'recordings'))).toEqual([])
  })

  it('asks for the frames of games as the settings say, and tells how that goes', async () => {
    const { r, sent, event } = recorder()
    const seen = vi.fn()
    r.onRecorder(seen)
    await r.record(true)
    expect(sent[0]).toEqual(['rec.start', { frames: true }])
    expect((await r.recorder()).frames).toEqual({ on: false, why: null })
    event({ type: 'rec.frames', on: true, why: null })
    expect((await r.recorder()).frames).toEqual({ on: true, why: null })
    event({ type: 'rec.frames', on: false, why: 'Klatki gier nie są nagrywane.' })
    expect(seen).toHaveBeenLastCalledWith(expect.objectContaining({ on: true, frames: { on: false, why: 'Klatki gier nie są nagrywane.' } }))
    // What was wrong with the last recording is not said of the next one.
    await r.record(false)
    expect((await r.recorder()).frames).toEqual({ on: false, why: null })
    const off = recorder({ frames: false })
    await off.r.record(true)
    expect(off.sent[0]).toEqual(['rec.start', { frames: false }])
  })

  it('the list says how many times the game stuttered, and nothing where there are no frames', async () => {
    const { r } = recorder()
    await r.record(true)
    await r.mark()
    expect((await r.recordings())[0]).not.toHaveProperty('stutters')
    const rows = Array.from({ length: 200 }, (_, i): RecordingFrame => [i * 17 + (i > 150 ? 300 : 0), 7, i === 151 ? 317 : i ? 17 : 0, -2])
    const game = recorder({ rows })
    await game.r.record(true)
    expect(await game.r.mark()).toMatchObject({ ok: true, value: { stutters: 1 } })
    expect((await game.r.recordings()).map((x) => x.stutters)).toContain(1)
    // The picture may have stood at the end: nobody knows, so nobody says „none”.
    const still = recorder({ rows: rows.slice(0, 150) })
    await still.r.record(true)
    expect(await still.r.mark()).toMatchObject({ ok: true, value: { stutters: null } })
  })

  it('reads each recording once, however often the list is asked for, and again when its file is another one', async () => {
    const { r } = recorder()
    await r.record(true)
    await r.mark()
    const file = join(dir, 'recordings', readdirSync(join(dir, 'recordings'))[0]!)
    const mtime = new Date(1_700_000_000_000)
    utimesSync(file, mtime, mtime)
    const [first] = await r.recordings()
    writeFileSync(file, ' '.repeat(statSync(file).size))
    utimesSync(file, mtime, mtime)
    expect(await r.recordings()).toEqual([first])
    utimesSync(file, mtime, new Date(mtime.getTime() + 5000))
    expect((await r.recordings())[0]).toMatchObject({ unreadable: true })
    await r.removeRecording(first!.id)
    expect(await r.recordings()).toEqual([])
  })

  it('says how long it is, and keeps nothing while there is nothing yet', async () => {
    const { r } = recorder()
    await r.record(true)
    expect(await r.mark()).toMatchObject({ ok: true, value: { seconds: 4 } })
    expect((await r.recordings())[0]!.seconds).toBe(4)
    rmSync(join(dir, 'recordings'), { recursive: true })
    const empty = recorder({ samples: 0 })
    await empty.r.record(true)
    expect(await empty.r.mark()).toMatchObject({ ok: false, error: expect.stringContaining('dopiero się zaczęło') })
    expect(readdirSync(join(dir, 'recordings'))).toEqual([])
  })

  it('a folder that cannot be made or read is said, by the shortcut too', async () => {
    writeFileSync(join(dir, 'recordings'), 'nie folder')
    const { r, shortcuts } = recorder()
    await r.record(true)
    shortcuts.get('Ctrl+Shift+F9')!()
    await vi.waitFor(async () => expect((await r.recorder()).note).toContain('Nie udało się utworzyć folderu nagrań'))
    await expect(r.recordings()).rejects.toThrow()
  })

  it('a taken shortcut, a refused start and an agent that ended are said', async () => {
    const taken = recorder({ free: false })
    await taken.r.record(true)
    expect(await taken.r.recorder()).toMatchObject({ on: true, shortcutFree: false })
    const refused = recorder({ start: no('zajete', 'Nagrywanie już trwa.') })
    expect(await refused.r.record(true)).toEqual({ ok: false, error: 'Nagrywanie już trwa.', code: 'zajete' })
    expect((await refused.r.recorder()).on).toBe(false)
    const { r, gone, shortcuts } = recorder()
    const states: RecorderState[] = []
    r.onRecorder((s) => states.push(s))
    await r.record(true)
    gone()
    expect(states.at(-1)).toMatchObject({ on: false, note: expect.stringContaining('przerwało się') })
    expect(shortcuts.size).toBe(0)
    expect(await r.mark()).toMatchObject({ ok: false })
  })

  it('a recording that broke inside the agent stops being shown as running', async () => {
    const { r, event, shortcuts } = recorder()
    await r.record(true)
    event({ type: 'scan.progress' })
    expect((await r.recorder()).on).toBe(true)
    event({ type: 'rec.failed', error: 'Za mało pamięci.' })
    expect(await r.recorder()).toMatchObject({ on: false, note: expect.stringContaining('Za mało pamięci.') })
    expect(shortcuts.size).toBe(0)
    // The next one starts normally.
    expect(await r.record(true)).toMatchObject({ ok: true })
  })

  it('a recording the shortcut could not save is said in the window, not only in the log', async () => {
    const { r, shortcuts, beep } = recorder({ mark: no('blad', 'Na dysku zabrakło miejsca.') })
    await r.record(true)
    shortcuts.get('Ctrl+Shift+F9')!()
    await vi.waitFor(async () => expect((await r.recorder()).note).toMatch(/^Skrót o \d\d:\d\d nie zapisał nagrania\. Na dysku zabrakło miejsca\.$/))
    expect(beep).not.toHaveBeenCalled()
    expect((await r.recorder()).on).toBe(true)
  })

  it('a damaged recording is on the list as one that does not read, and stays on the disk', async () => {
    const { r } = recorder()
    await r.record(true)
    await r.mark()
    writeFileSync(join(dir, 'recordings', '5.json'), '{')
    writeFileSync(join(dir, 'recordings', 'notatka.txt'), 'x')
    const list = await r.recordings()
    expect(list).toHaveLength(2)
    expect(list[0]).not.toHaveProperty('unreadable')
    expect(list[1]).toEqual({ id: '5', at: 5, moments: [], seconds: 0, unreadable: true })
    expect(readFileSync(join(dir, 'recordings', '5.json'), 'utf8')).toBe('{')
  })
})
