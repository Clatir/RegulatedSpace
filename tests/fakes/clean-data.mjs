// What „Czyszczenie” asks the helper for (docs/kontrakty.md 8): the open programs and the tools of Windows. No process
// and no file is touched.
//
//   RS_FAKE_APPS          a JSON array {pid, name, title, windows?, guarded?, stubborn?} of programs that are open; `stubborn`
//                         ones do not close when asked politely; =fail, nobody can tell what is open
//   RS_FAKE_FILES=<file>  a JSON file {path: {bytes, files, newest, error?}}: what `files.measure` finds on the disk now (a
//                         path that is not in it is not there); without it the made-up numbers of programs-data.mjs
//   RS_FAKE_MEASURE_MS=<n>  how long one part of that takes
//   RS_FAKE_CLEAN_MS=<n>  how long a tool of Windows works after the consent
//   RS_FAKE_CLEAN=going   it is still at work when rs-admin stops waiting for it
//   RS_FAKE_FREED=<n>     how many bytes a tool of Windows wins; without it nobody knows
//   RS_FAKE_CONSENT=deny  the consent window is refused
import { randomBytes } from 'node:crypto'
import { readFileSync } from 'node:fs'

const ACCOUNT = 'S-1-5-21-1001'
const SUMMARY = { 'component-cleanup': 'Sprzątanie składników Windowsa', 'windows-old': 'Usunięcie poprzedniego Windowsa z dysku C:, bez cofnięcia', 'recycle-bin': 'Opróżnienie Twojego Kosza' }

/** What rs-admin writes to the journal: what was done and on which disks. */
const DONE = { 'component-cleanup': 'Posprzątano składniki Windowsa na dysku C:.', 'windows-old': 'Usunięto poprzedniego Windowsa z dysku C:.', 'recycle-bin': 'Opróżniono Kosz na dyskach C: i D:.' }

/** `note` writes a line of the journal. */
export function createCleanData(env, note = () => undefined) {
  let apps = env.RS_FAKE_APPS && env.RS_FAKE_APPS !== 'fail' ? JSON.parse(env.RS_FAKE_APPS) : []
  const tickets = new Map()
  const no = (code, error) => ({ ok: false, code, error })
  const files = env.RS_FAKE_FILES ? JSON.parse(readFileSync(env.RS_FAKE_FILES, 'utf8')) : null
  const measured = (path, k) => {
    const f = files[path]
    if (f?.error) return { path, code: 'uzywane', error: f.error }
    return !f ? { path, code: 'brak', error: 'Nie ma takiego pliku ani folderu.' } : { path, dir: f.files !== 1, record: 100 + k, seq: 1, stamp: String(k + 1), ...f }
  }

  const counting = (now) => (env.RS_FAKE_MEASURE_MS ? { delay: Number(env.RS_FAKE_MEASURE_MS), reply: () => now } : now)
  /** The names in the folder of this path that a database has beside it. */
  const beside = (path) => {
    const folder = path.slice(0, path.lastIndexOf('\\') + 1)
    return { path, names: Object.keys(files).filter((f) => f.startsWith(folder) && !f.slice(folder.length).includes('\\') && /.-(wal|shm|journal)$/i.test(f)).map((f) => f.slice(folder.length)) }
  }

  function agent(m) {
    const app = apps.find((a) => a.pid === m.pid && (a.born ?? String(a.pid)) === m.born)
    switch (m.cmd) {
      case 'app.list':
        if (env.RS_FAKE_APPS === 'fail') return no('blad', 'Windows nie oddał listy programów.')
        return { ok: true, account: ACCOUNT, apps: apps.filter((a) => m.names.includes(a.name)).map(({ stubborn: _, ...a }) => ({ guarded: false, born: String(a.pid), windows: a.title ? 1 : 0, ...a })) }
      case 'app.close':
        if (!app) return no('brak', 'Tego programu już nie ma.')
        if (!app.stubborn) apps = apps.filter((a) => a !== app)
        return { ok: true }
      case 'app.kill':
        if (!app) return no('brak', 'Tego programu już nie ma.')
        apps = apps.filter((a) => a !== app)
        return { ok: true }
      case 'files.measure':
        return files && counting({ ok: true, items: m.paths.map(measured), ...(m.beside && { beside: m.beside.map(beside) }) })
      case 'bin.check':
        return { ok: true }
      case 'admin.run': {
        const t = tickets.get(m.ticketId)
        if (!t) return null
        if (t.summary !== m.summary) return no('bilet', 'Bilet jest nieważny.')
        if (env.RS_FAKE_CONSENT === 'deny') return no('zgoda', 'Nie wyrażono zgody w oknie Windowsa, więc nic się nie zmieniło.')
        t.done = env.RS_FAKE_CLEAN !== 'going'
        return { delay: Number(env.RS_FAKE_CLEAN_MS ?? 0), reply: () => {
          note('czyszczenie', t.done ? DONE[t.what] : `${DONE[t.what]} Windows jeszcze pracował.`, t.done && env.RS_FAKE_FREED ? { bytes: Number(env.RS_FAKE_FREED) } : { unsized: true })
          return t.done ? { ok: true } : no('trwa', 'Windows nadal sprząta w tle. Ile zostało, zobaczysz po następnym skanie.') } }
      }
      default:
        return null
    }
  }

  function service(call) {
    if (call.cmd === 'files.measureStop') return { ok: true }
    if (call.cmd === 'clean.ticket') {
      const ticketId = randomBytes(8).toString('hex')
      const summary = SUMMARY[call.what]
      if (!summary) return no('argument', 'Nieznany rodzaj sprzątania.')
      tickets.set(ticketId, { what: call.what, summary, done: false })
      return { ok: true, ticketId, summary }
    }
    if (call.cmd === 'clean.result') {
      const done = tickets.get(call.ticketId)?.done
      tickets.delete(call.ticketId)
      return done ? { ok: true, ...(env.RS_FAKE_FREED && { freed: Number(env.RS_FAKE_FREED) }) } : no('brak', 'Nie ma takiego sprzątania.')
    }
    return null
  }

  return { agent, service }
}
