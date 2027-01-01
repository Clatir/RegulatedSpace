// The made-up computer behind „Programy”, „Kwarantanna” and „Usuń” (docs/kontrakty.md 6 and 7): installed programs, the
// traces of their use, the quarantine with its tickets and the journal. Nothing here touches a file.
//
//   RS_FAKE_PROGRAMS=1        a computer with programs; without it the list is empty; =fail, it cannot be read
//   RS_FAKE_PROGRAMS=zamula   the programs whose entries and processes „Co zamula” shows (slow-data.mjs)
//   RS_FAKE_QUARANTINE=1      the quarantine and the journal start with things in them, otherwise empty
//   RS_FAKE_BIN_MANY=<n>      so many more small things in the quarantine
//   RS_FAKE_BIN_MS=<n>        how long one q.put or q.restore takes
//   RS_FAKE_BIN_GAPS=<text>   what the quarantine says it could not read
//   RS_FAKE_CHANGED=<text>    a path with this text changes on its way: it lies in the quarantine and says so
//   RS_FAKE_JOURNAL=<n>       so many more lines in the journal
//   RS_FAKE_IN_USE=<text>     a path with this text is open in another program: q.put refuses it
//   RS_FAKE_LOST=<text>       nobody knows what became of a path with this text (the code is the window's own, after a lost answer)
//   RS_FAKE_DIES_MS=<n>       the service breaks off half-way through the first q.put of several things and answers nothing for so long
//   RS_FAKE_SHARED=<text>     a path with this text has files with other names elsewhere
//   RS_FAKE_TAKEN=<text>      the old name of a path with this text is taken: it comes back under another one
//   RS_FAKE_ADMIN=<text>      where a path with this text lies, only an administrator may write: to take it (q.put) and to put it
//                             back (q.restore) Windows has to be asked (q.allow, q.allowBack)
//   RS_FAKE_BIN_FAIL=1        the quarantine cannot be read
//   RS_FAKE_UNINSTALL_MS      how long an uninstaller takes (default 200)
//   RS_FAKE_UNINSTALL_START_MS  how long until its window is open (default 0)
//   RS_FAKE_MEASURE_FAIL=<n>  the first n times the folders left behind cannot be measured
//   RS_FAKE_PROGRAMS_MS       how long the list of programs is read
//   RS_FAKE_UNINSTALL=stays   the uninstaller ends and the program is still on the list
//   RS_FAKE_UNINSTALL_FAIL=<text>    the uninstaller of a program with this text in its name does not start
//   RS_FAKE_UNINSTALL_STAYS=<text>   it ends and this one program is still on the list
//   RS_FAKE_BROWSER=1         Google Chrome is on the list too
//   RS_FAKE_OWN=1             RegulatedSpace is on the list itself, as after its installer
//   RS_FAKE_CONSENT=deny      the consent window is refused
//   RS_FAKE_CONSENT=part      the removal takes the first thing and cannot take the others: they lie in the quarantine, with the reason
//   RS_FAKE_CONSENT=busy      the first removal finds the quarantine taken by another operation, the next one does not
//   RS_FAKE_PURGE_MS=<n>      how long rs-admin removes, after a tenth of it for the consent and one for the check
//   RS_FAKE_PURGE_KEEPS=<text>   a path with this text may not be removed: q.ticket says so
import { randomBytes } from 'node:crypto'
import { WARNINGS } from './slow-data.mjs'

const DAY = 24 * 60 * 60_000
const GB = 1024 ** 3
/** A size in bytes, whole as the service gives it. */
const gb = (n) => Math.round(n * GB)
const MB = 1024 ** 2
const QUARANTINE_DAYS = 14

const program = (id, name, o = {}) => ({
  id,
  name,
  publisher: null,
  version: null,
  source: 'windows',
  installedAt: null,
  folder: null,
  executables: [],
  claimedBytes: null,
  canUninstall: true,
  essential: null,
  protected: null,
  ...o
})

function computer(now) {
  const ago = (days) => now - days * DAY
  const entries = [
    program('win:EdytorGrafiki', 'Edytor Grafiki 4.2', { publisher: 'Studio Przykład', version: '4.2.0', installedAt: ago(800), folder: 'C:\\Program Files\\Edytor Grafiki', executables: ['C:\\Program Files\\Edytor Grafiki\\grafika.exe'] }),
    program('win:PakietBiurowy', 'Pakiet Biurowy', { publisher: 'Biuro Testowe', version: '12.1', installedAt: ago(700), folder: 'C:\\Program Files\\Pakiet Biurowy', executables: ['C:\\Program Files\\Pakiet Biurowy\\edytor.exe'] }),
    program('win:StaryOdtwarzacz', 'Stary Odtwarzacz', { publisher: 'Dawna Firma', version: '1.3', installedAt: ago(1500), folder: 'C:\\Program Files (x86)\\Stary Odtwarzacz', quiet: true, executables: ['C:\\Program Files (x86)\\Stary Odtwarzacz\\odtwarzacz.exe'] }),
    program('steam:100', 'Gwiezdny Szlak', { source: 'steam', installedAt: ago(500), folder: 'C:\\XboxGames\\Gwiezdny Szlak', executables: ['C:\\XboxGames\\Gwiezdny Szlak\\GwiezdnySzlak.exe'] }),
    program('win:Kreslarz', 'Kreślarz – rysunek techniczny dla studentów, wydanie rozszerzone z biblioteką części', { publisher: 'Uczelniane Narzędzia i Spółka', version: '2024.1', installedAt: ago(600), claimedBytes: gb(2.1), executables: ['C:\\Kreslarz\\kreslarz.exe'] }),
    program('win:Sterownik', 'Sterownik drukarki testowej', { publisher: 'Drukarki Testowe', installedAt: ago(900), essential: 'sterownik' }),
    program('win:Nowy', 'Nowy Notatnik', { publisher: 'Studio Przykład', installedAt: ago(20), executables: ['C:\\Notatnik\\notatnik.exe'] }),
    program('store:Microsoft.BingNews_8wekyb3d8bbwe', 'Wiadomości', { publisher: 'Microsoft', source: 'store', installedAt: ago(400), executables: [], quiet: true }),
    program('win:BezDeinstalatora', 'Przenośne Narzędzie', { installedAt: null, canUninstall: false })
  ]
  const traces = {
    user: [
      { source: 'userassist', program: 'C:\\Program Files\\Pakiet Biurowy\\edytor.exe', at: ago(3) },
      { source: 'userassist', program: 'C:\\Program Files\\Edytor Grafiki\\grafika.exe', at: ago(380) },
      { source: 'launcher', program: 'C:\\XboxGames\\Gwiezdny Szlak\\GwiezdnySzlak.exe', at: ago(250) }
    ],
    system: [
      { source: 'prefetch', program: 'C:\\Program Files (x86)\\Stary Odtwarzacz\\odtwarzacz.exe', at: ago(430) },
      { source: 'prefetch', program: 'C:\\Kreslarz\\kreslarz.exe', at: ago(270) }
    ]
  }
  return { entries, traces, coverage: [{ source: 'prefetch', since: ago(900) }, { source: 'bam', since: ago(14) }] }
}

/** The programs behind some of the entries of slow-data.mjs. */
const slowComputer = () => ({
  entries: [
    program('win:Gwiazdozbior', 'Gwiazdozbiór – klient gier', { publisher: 'Zmyślone Gry sp. z o.o.', folder: 'C:\\Program Files (x86)\\Gwiazdozbiór' }),
    program('win:ZmyslonaKopia', 'Zmyślona Kopia', { publisher: 'Zmyślona Kopia', folder: 'C:\\Program Files\\Zmyślona Kopia', quiet: true }),
    program('win:Drukarka', 'Drukarka domowa', { publisher: 'Drukarka domowa SA', folder: 'C:\\Program Files\\Drukarka domowa', essential: 'sterownik' }),
    program('win:Czytnik', 'Czytnik kanałów', { publisher: 'Zmyślona Firma', folder: 'C:\\Program Files (x86)\\Czytnik kanałów', canUninstall: false }),
    program('win:Argus', 'Argus Monitor', { publisher: 'Argotronic UG', folder: 'C:\\Program Files (x86)\\ArgusMonitor', essential: 'w-tle', protected: { id: 'argus', warning: WARNINGS.argus } })
  ],
  traces: { user: [], system: [] },
  coverage: []
})

/** `tell` sends an event of the agent. */
export function createProgramsData(env, tell = () => undefined) {
  const started = Date.now()
  const ago = (days) => started - days * DAY
  const full = env.RS_FAKE_PROGRAMS === '1'
  const pc = full ? computer(started) : env.RS_FAKE_PROGRAMS === 'zamula' ? slowComputer() : { entries: [], traces: { user: [], system: [] }, coverage: [] }
  if (env.RS_FAKE_OWN === '1') pc.entries.push(program('hkcu:6E75BA91-33EF-4354-9C84-99104F99902B', 'RegulatedSpace', { publisher: 'RegulatedSpace', version: '1.1.0', installedAt: ago(3) }))
  if (env.RS_FAKE_BROWSER === '1') pc.entries.push(program('win:Google Chrome', 'Google Chrome', { publisher: 'Google LLC', version: '140.0', installedAt: ago(300), folder: 'C:\\Program Files\\Google\\Chrome\\Application' }))
  /** Path of each thing in the quarantine by its id. */
  const bin = new Map()
  /** Rises with every change of the quarantine: pages of two versions do not make one list. */
  let version = 1
  const journal = []
  const tickets = new Map()
  let number = 0
  let unmeasured = Number(env.RS_FAKE_MEASURE_FAIL ?? 0)
  /** Ends the waiting for the uninstaller that works now; it is left working. */
  let giveUp = null

  const has = (path, what) => !!what && path.toLowerCase().includes(what.toLowerCase())
  const note = (what, summary, o = {}) => journal.unshift({ id: `j${++number}`, at: Date.now(), what, summary, path: null, files: 0, bytes: 0, ok: true, undo: null, ...o })
  const keepIn = (id, item) => bin.set(id, { id, expired: Date.now() - item.movedAt >= QUARANTINE_DAYS * DAY, ...item, ...(has(item.path, env.RS_FAKE_SHARED) && { shared: true }) })

  if (env.RS_FAKE_QUARANTINE === '1') {
    const seed = [
      ['q-instalator', { path: 'C:\\Users\\Test\\Downloads\\instalator starego edytora.exe', dir: false, bytes: gb(1.2), files: 1, movedAt: ago(20), reason: 'Usunięte z ekranu „Dysk”' }],
      ['q-resztki', { path: 'C:\\Users\\Test\\AppData\\Local\\Studio Przykład\\Edytor Grafiki 3 – ustawienia, pamięć podręczna i kopie robocze projektów\\wersja poprzednia', dir: true, bytes: 340 * MB, files: 812, movedAt: ago(16), reason: 'Pozostałość po programie „Edytor Grafiki 3”' }],
      ['q-nagranie', { path: 'D:\\Nagrania\\lot nad jeziorem.mp4', dir: false, bytes: 4 * GB, files: 1, movedAt: ago(2), reason: 'Usunięte z ekranu „Dysk”' }]
    ]
    for (const [id, item] of seed) {
      keepIn(id, item)
      note('przeniesienie', 'Przeniesiono do kwarantanny.', { at: item.movedAt, path: item.path, files: item.files, bytes: item.bytes, undo: { kind: 'kwarantanna', id } })
    }
    note('zmiana', 'Wyłączono „Gwiazdozbiór – klient gier” z autostartu.', { at: ago(1), undo: { kind: 'zmiana', id: 'c1' } })
    note('usuniecie', 'Usunięto trwale 3 pliki.', { at: ago(1) - 60_000, files: 3, bytes: 2 * GB })
    note('odinstalowanie', 'Odinstalowano „Stary Konwerter”.', { at: ago(3) })
    note('przeniesienie', 'Przeniesiono do kwarantanny.', { at: ago(5), path: 'E:\\Kopie\\zdjęcia z wakacji', files: 640, bytes: 3 * GB, away: true })
    note('przeniesienie', 'Przeniesiono do kwarantanny.', { at: ago(6), path: 'C:\\Users\\Test\\Documents\\Pusty folder' })
    note('usuniecie', 'Usuwanie przerwano w połowie.', { at: ago(7), path: 'C:\\Gry\\Stara gra', files: 9721, bytes: 76 * MB, ok: false, stayed: { files: 20_279, bytes: 158 * MB } })
    note('usuniecie', 'Usuwanie przerwano w połowie.', { at: ago(8), path: 'C:\\Gry\\Druga gra', ok: false, stayed: null })
    note('czyszczenie', 'Opróżniono Kosz na dyskach C: i D:.', { at: ago(9), bytes: gb(1.1) })
    note('czyszczenie', 'Posprzątano składniki Windowsa na dysku C:. Windows jeszcze pracował.', { at: ago(10), unsized: true })
    note('przeniesienie', 'Plik jest otwarty w innym programie.', { at: ago(4), path: 'C:\\Users\\Test\\Documents\\arkusz.xlsx', files: 1, bytes: 2 * MB, ok: false })
    journal.sort((a, b) => b.at - a.at)
  }
  for (let k = 1; k <= Number(env.RS_FAKE_BIN_MANY ?? 0); k++) keepIn(`q-drobny${k}`, { path: `C:\\Users\\Test\\Pictures\\drobny ${k}.jpg`, dir: false, bytes: MB, files: 1, movedAt: ago(1) - k * 1000, reason: 'Usunięte z ekranu „Dysk”' })
  for (let k = 1; k <= Number(env.RS_FAKE_JOURNAL ?? 0); k++)
    journal.push({ id: `old${k}`, at: ago(30 + k), what: 'przywrocenie', summary: 'Przywrócono z kwarantanny.', path: `C:\\Users\\Test\\Documents\\stary plik ${k}.txt`, files: 1, bytes: 1024 * k, ok: true, undo: null })

  const ok = (extra = {}) => ({ ok: true, ...extra })
  const no = (code, error) => ({ ok: false, code, error })

  const slowlyBy = (ms, reply) => (ms ? { delay: Number(ms), reply } : reply())
  const slowly = (reply) => (env.RS_FAKE_BIN_MS ? { delay: Number(env.RS_FAKE_BIN_MS), reply } : reply())

  const theirs = (path) => has(path, env.RS_FAKE_ADMIN)
  const sum = (items, key) => items.reduce((a, i) => a + i[key], 0)

  /** A question to Windows; `work` = what the ticket is good for once somebody has said yes. */
  function ask(kind, summary, work, extra) {
    const ticketId = randomBytes(8).toString('hex')
    tickets.set(ticketId, { kind, summary, work })
    return ok({ ticketId, summary, ...extra })
  }

  /** The order of a consent that was given; it is good once. */
  function agreed(kind, ticketId) {
    const t = tickets.get(ticketId)
    if (t?.kind !== kind || !t.given) return null
    tickets.delete(ticketId)
    return t.work
  }

  const stale = () => no('brak', 'Przygotowana operacja jest już nieaktualna. Zacznij jeszcze raz.')

  /** One consent names every folder it is about, so it may cover only some of them: `paths` = which. Here one folder at a time. */
  function allow(call) {
    const folder = (path) => path.replace(/\\[^\\]*$/, '')
    const items = call.items.filter((i) => folder(i.path) === folder(call.items[0].path))
    const paths = items.map((i) => i.path), files = sum(items, 'files')
    return ask('take', `Do kwarantanny: ${files} plików: ${items.length > 1 ? `${folder(paths[0])}\\ (${items.length} rzeczy)` : paths[0]}`, { ...call, items }, { paths, files, bytes: sum(items, 'bytes') })
  }

  /** The same for the way back: `ids` = which. */
  function allowBack(call) {
    const folder = (id) => bin.get(id).path.replace(/\\[^\\]*$/, '')
    const missing = call.ids.find((id) => !bin.has(id))
    if (missing) return no('brak', 'Tej pozycji nie ma już w kwarantannie.')
    const ids = call.ids.filter((id) => folder(id) === folder(call.ids[0]))
    const items = ids.map((id) => bin.get(id))
    const files = sum(items, 'files')
    return ask('back', `Powrót z kwarantanny: ${files} plików: ${ids.length > 1 ? `${folder(ids[0])}\\ (${ids.length} rzeczy)` : items[0].path}`, { ids }, { ids, files, bytes: sum(items, 'bytes') })
  }

  function put(call, consent = false) {
    version++
    const results = call.items.map((i) => {
      if ((call.keep ?? []).some((k) => i.path === k || i.path.startsWith(`${k}\\`))) return { path: i.path, code: 'odmowa', error: 'Oznaczone „nie ruszać”.' }
      if (has(i.path, env.RS_FAKE_IN_USE)) return { path: i.path, code: 'uzywane', error: 'Inny program ma to otwarte. Zamknij go i spróbuj jeszcze raz.', detail: 'Odtwarzacz' }
      if (has(i.path, env.RS_FAKE_LOST)) return { path: i.path, code: 'nie-wiadomo', error: 'Pomocnik przestał odpowiadać, a kwarantanny nie udało się odczytać.' }
      if (theirs(i.path) && !consent) return { path: i.path, code: 'uprawnienia', error: 'To należy do administratora komputera. Przeniesienie wymaga zgody Windowsa.' }
      const id = `q-${randomBytes(6).toString('hex')}`
      const shared = has(i.path, env.RS_FAKE_SHARED) && { shared: true }
      keepIn(id, { path: i.path, dir: !/\.[A-Za-z0-9]{1,5}$/.test(i.path), bytes: i.bytes, files: i.files, movedAt: Date.now(), reason: call.reason, ...shared })
      note('przeniesienie', 'Przeniesiono do kwarantanny.', { path: i.path, files: i.files, bytes: i.bytes, undo: { kind: 'kwarantanna', id } })
      if (has(i.path, env.RS_FAKE_CHANGED)) return { path: i.path, id, code: 'zmienione', error: 'Zmienił się w ostatniej chwili. Leży w kwarantannie razem ze zmianą.' }
      return { path: i.path, id, ...shared }
    })
    return ok({ results })
  }

  function restore(call, consent = false) {
    version++
    const results = call.ids.map((id) => {
      const item = bin.get(id)
      if (!item) return { id, code: 'brak', error: 'Tej pozycji nie ma już w kwarantannie.' }
      if (has(item.path, env.RS_FAKE_LOST)) return { id, code: 'nie-wiadomo', error: 'Pomocnik przestał odpowiadać, a kwarantanny nie udało się odczytać.' }
      if (theirs(item.path) && !consent) return { id, code: 'uprawnienia', error: 'W tym miejscu może pisać tylko administrator komputera. Przywrócenie wymaga zgody Windowsa.' }
      bin.delete(id)
      const path = has(item.path, env.RS_FAKE_TAKEN) ? item.path.replace(/(\.[^.\\]*)?$/, ' (przywrócone)$1') : item.path
      note('przywrocenie', 'Przywrócono z kwarantanny.', { path, files: item.files, bytes: item.bytes })
      return { id, path }
    })
    return ok({ results })
  }

  /** Tickets that wait for the rest of their things (`more`). */
  const drafts = new Map()
  /** Removals of rs-admin by their ticket, under way and ended. */
  const removals = new Map()
  let taken = env.RS_FAKE_CONSENT === 'busy'

  function ticket(call) {
    const before = call.draft === undefined ? [] : drafts.get(call.draft)
    if (!before) return no('zmienione', 'Przygotowane usuwanie jest już nieaktualne. Zacznij jeszcze raz.')
    drafts.delete(call.draft)
    const left = call.ids.flatMap((id) => {
      const item = bin.get(id)
      if (!item) return [{ id, code: 'brak', error: 'Tej pozycji nie ma już w kwarantannie.' }]
      return has(item.path, env.RS_FAKE_PURGE_KEEPS) ? [{ id, path: item.path, code: 'zmienione', error: 'Ktoś zmienił tę rzecz w kwarantannie, więc nie wiadomo, co by zniknęło.' }] : []
    })
    const ids = [...before, ...call.ids.filter((id) => !left.some((l) => l.id === id))]
    const items = ids.map((id) => bin.get(id))
    const [files, bytes] = [sum(items, 'files'), sum(items, 'bytes')]
    if (call.more) {
      const draft = randomBytes(8).toString('hex')
      drafts.set(draft, ids)
      return ok({ left, files, bytes, draft })
    }
    if (!ids.length) return no(left[0].code, left[0].error)
    return ask('purge', `Usunięcie na stałe: ${files} plików`, { ids }, { left, files, bytes, paths: items.slice(0, 200).map((i) => i.path), morePaths: Math.max(0, items.length - 200) })
  }

  /** What rs-admin does with a ticket somebody has agreed to: `share` of the time has gone when it was stopped, or all of it. */
  function remove(ticketId, ids, ms) {
    const from = Date.now()
    const work = { ids, from, ms, items: ids.map((id) => bin.get(id)), stopped: null, end: null }
    removals.set(ticketId, work)
    const finish = () => {
      if (work.stopped === null && Date.now() - from < ms) return { delay: 50, reply: finish }
      version++
      const count = work.stopped ?? (env.RS_FAKE_CONSENT === 'part' ? 1 : ids.length)
      const why = work.stopped === null ? 'Plik jest używany przez inny program.' : 'usuwanie zostało przerwane'
      for (const id of ids.slice(0, count)) {
        const item = bin.get(id)
        bin.delete(id)
        note('usuniecie', 'Usunięto trwale.', { path: item.path, files: item.files, bytes: item.bytes, movedAt: item.movedAt })
      }
      // Only what was tried has a line; what „Przerwij” came before has none.
      if (work.stopped === null) for (const i of work.items.slice(count)) note('usuniecie', 'Nie udało się usunąć.', { path: i.path, ok: false, stayed: { files: i.files, bytes: i.bytes } })
      const [gone, stays] = [work.items.slice(0, count), work.items.slice(count)]
      work.end = { state: 'koniec', gone: gone.length, files: sum(gone, 'files'), bytes: sum(gone, 'bytes'), left: stays.map((i) => ({ id: i.id, path: i.path, error: why })) }
      if (work.stopped !== null) return no('przerwane', 'Przerwano. To, co nie zdążyło zniknąć, nadal leży w kwarantannie.')
      return stays.length ? no('czesciowo', 'Części rzeczy nie udało się usunąć.') : ok()
    }
    return finish()
  }

  function purging(call) {
    const w = removals.get(call.ticketId)
    if (!w) return ok({ state: 'zgoda' })
    if (w.end) return ok(w.end)
    const share = (Date.now() - w.from) / w.ms
    if (share < 0.1) return ok({ state: 'zgoda' })
    const [things, files] = [w.items.length, sum(w.items, 'files')]
    const at = share < 0.2 ? 0 : Math.min(1, (share - 0.2) / 0.8)
    return ok({ state: share < 0.2 ? 'sprawdzanie' : 'usuwanie', things: Math.floor(at * things), ofThings: things, files: Math.floor(at * files), ofFiles: files })
  }

  function purgeStop(call) {
    const w = removals.get(call.ticketId)
    if (w && !w.end) w.stopped = purging(call).things ?? 0
    return ok({ stopping: !!w && !w.end })
  }

  /** Null for a ticket that is not of the quarantine: „Co zamula” has tickets of its own. */
  function admin(m) {
    const t = tickets.get(m.ticketId)
    if (!t) return null
    if (t.summary !== m.summary) return no('bilet', 'Bilet jest nieważny.')
    if (env.RS_FAKE_CONSENT === 'deny') {
      tickets.delete(m.ticketId)
      return no('zgoda', `Nie wyrażono zgody w oknie Windowsa, więc nic ${t.kind === 'purge' ? 'nie zostało usunięte' : 'się nie zmieniło'}.`)
    }
    if (t.kind !== 'purge') {
      t.given = true
      return ok()
    }
    tickets.delete(m.ticketId)
    if (taken) {
      taken = false
      return no('zajete', 'Trwa inna operacja na kwarantannie. Nic nie zostało usunięte. Spróbuj za chwilę.')
    }
    return remove(m.ticketId, t.work.ids, Number(env.RS_FAKE_PURGE_MS ?? 0))
  }

  let doubles = null
  /** RS_FAKE_DOUBLES: a JSON object of paths and lengths of the files that can be read. */
  const doublesOf = () => (doubles ??= new Map(Object.entries(JSON.parse(env.RS_FAKE_DOUBLES ?? '{}'))))
  const digests = (path) =>
    doublesOf().has(path) ? { size: doublesOf().get(path), digest: path.slice(path.lastIndexOf('\\') + 1).replace(/( \(\d+\)| - kopia)(?=\.)/, '').toLowerCase(), mark: `plik ${path}` } : { code: 'zajete', error: 'Plik jest używany przez inny program.' }

  /** The reply to a command of the agent, null when it is none of these. */
  function agent(m) {
    switch (m.cmd) {
      case 'programs.list':
        if (env.RS_FAKE_PROGRAMS === 'fail') return no('blad', 'Lista programów Windowsa nie odpowiada.')
        return slowlyBy(env.RS_FAKE_PROGRAMS_MS, () => ok({ entries: pc.entries, gaps: full ? ['Nie udało się odczytać listy gier z jednej biblioteki.'] : [] }))
      case 'usage.user':
        return ok({ traces: pc.traces.user })
      case 'programs.uninstall': {
        const entry = pc.entries.find((e) => e.id === m.program)
        if (!entry) return no('brak', 'Tego programu nie ma na liście.')
        setTimeout(() => tell({ type: 'uninstall.started', program: entry.id }), Number(env.RS_FAKE_UNINSTALL_START_MS ?? 0))
        return {
          delay: Number(env.RS_FAKE_UNINSTALL_MS ?? 200),
          early: (done) => (giveUp = { id: entry.id, end: () => done(ok({ gone: !pc.entries.includes(entry), launcher: false, waited: false })) }),
          reply: () => {
            giveUp = null
            if (entry.source === 'steam') {
              // The person removes it there a moment later.
              if (env.RS_FAKE_UNINSTALL !== 'stays') setTimeout(() => (pc.entries = pc.entries.filter((e) => e !== entry)), 600)
              return ok({ gone: false, launcher: true, waited: true })
            }
            if (has(entry.name, env.RS_FAKE_UNINSTALL_FAIL)) return no('brak', 'Nie ma pliku, który odinstalowuje ten program. Zainstaluj go jeszcze raz i wtedy odinstaluj.')
            if (env.RS_FAKE_UNINSTALL === 'stays' || has(entry.name, env.RS_FAKE_UNINSTALL_STAYS)) return ok({ gone: false, launcher: false, waited: true })
            pc.entries = pc.entries.filter((e) => e !== entry)
            note('odinstalowanie', `Odinstalowano „${entry.name}”.`)
            return ok({ gone: true, launcher: false, waited: true })
          }
        }
      }
      case 'programs.uninstall.stop':
        if (giveUp?.id === m.program) giveUp.end()
        return ok()
      case 'programs.there':
        return ok({ there: pc.entries.some((e) => e.id === m.program) })
      // „film (1).mp4” and „film - kopia.mp4” have the content of „film.mp4”.
      case 'files.digest':
        return { delay: Number(env.RS_FAKE_DIGEST_MS ?? 20), reply: () => ok({ items: m.paths.map((path) => ({ path, ...digests(path) })) }) }
      case 'files.digest.stop':
        return ok()
      case 'files.measure':
        if (env.RS_FAKE_DOUBLES) return ok({ items: m.paths.map((path) => ({ path, dir: false, record: 1000 + [...path].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 1e9, 7), seq: 1, bytes: doublesOf().get(path) ?? 0, files: 1, stamp: 'p' })) })
        if (unmeasured-- > 0) return no('blad', 'Dysk nie odpowiada.')
        return ok({ ...(m.beside && { beside: m.beside.map((path) => ({ path, names: [] })) }), items: m.paths.map((path, k) => ({ path, dir: true, record: 100 + k, seq: 1, bytes: (k + 1) * 150 * MB, files: (k + 1) * 42, stamp: String(k + 1) })) })
      case 'admin.run':
        return admin(m)
      default:
        return null
    }
  }

  let died = false
  let silentUntil = 0
  /** Half of the part is done and nobody says which half. */
  function breakOff(call) {
    died = true
    put({ ...call, items: call.items.slice(0, Math.ceil(call.items.length / 2)) })
    silentUntil = Date.now() + Number(env.RS_FAKE_DIES_MS)
    return silence()
  }
  const silence = () => no('blad', 'Pomocnik przestał odpowiadać.')

  /** The reply to a command of the service, null when it is none of these. */
  function service(call) {
    if (Date.now() < silentUntil) return silence()
    switch (call.cmd) {
      case 'usage.system':
        return ok({ traces: pc.traces.system, coverage: pc.coverage, gaps: [] })
      case 'q.put':
        if (env.RS_FAKE_DIES_MS && !died && call.items?.length > 1) return breakOff(call)
        return slowly(() => {
          const order = call.ticketId ? agreed('take', call.ticketId) : call
          return order ? put(order, !!call.ticketId) : stale()
        })
      case 'q.allow':
        return allow(call)
      case 'q.list':
        return env.RS_FAKE_BIN_FAIL === '1' ? no('blad', 'Folderu kwarantanny na dysku D: nie da się odczytać.') : ok({ items: [...bin.values()].slice(call.offset, call.offset + 20), total: bin.size, version, gaps: env.RS_FAKE_BIN_GAPS ? [env.RS_FAKE_BIN_GAPS] : [] })
      case 'q.restore':
        return slowly(() => {
          const order = call.ticketId ? agreed('back', call.ticketId) : call
          return order ? restore(order, !!call.ticketId) : stale()
        })
      case 'q.allowBack':
        return allowBack(call)
      case 'q.ticket':
        return ticket(call)
      case 'q.purging':
        return purging(call)
      case 'q.purgeStop':
        return purgeStop(call)
      case 'journal.list':
        return ok({ entries: journal.slice(call.offset, call.offset + call.limit), total: journal.length })
      default:
        return null
    }
  }

  return { agent, service, note, lying: () => bin.size, holds: (path) => [...bin.values()].some((i) => i.path === path) }
}
