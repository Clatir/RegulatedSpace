// What „Czyszczenie” asks the helper for (docs/kontrakty.md 8): the open programs and the tools of Windows. No process
// and no file is touched.
//
//   RS_FAKE_APPS          a JSON array {pid, name, title, guarded?, stubborn?} of programs that are open; `stubborn` ones
//                         do not close when asked politely; =fail, nobody can tell what is open
//   RS_FAKE_FREED=<n>     how many bytes a tool of Windows wins; without it nobody knows
//   RS_FAKE_CONSENT=deny  the consent window is refused
import { randomBytes } from 'node:crypto'

const ACCOUNT = 'S-1-5-21-1001'
const SUMMARY = { 'component-cleanup': 'Sprzątanie składników Windowsa', 'windows-old': 'Usunięcie poprzedniego Windowsa', 'recycle-bin': 'Opróżnienie Twojego Kosza' }

export function createCleanData(env) {
  let apps = env.RS_FAKE_APPS && env.RS_FAKE_APPS !== 'fail' ? JSON.parse(env.RS_FAKE_APPS) : []
  const tickets = new Map()
  const no = (code, error) => ({ ok: false, code, error })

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
      case 'bin.check':
        return { ok: true }
      case 'admin.run': {
        const t = tickets.get(m.ticketId)
        if (!t) return null
        if (t.summary !== m.summary) return no('bilet', 'Bilet jest nieważny.')
        if (env.RS_FAKE_CONSENT === 'deny') return no('zgoda', 'Nie wyrażono zgody w oknie Windowsa, więc nic się nie zmieniło.')
        t.done = true
        return { ok: true }
      }
      default:
        return null
    }
  }

  function service(call) {
    if (call.cmd === 'clean.ticket') {
      const ticketId = randomBytes(8).toString('hex')
      const summary = SUMMARY[call.what]
      if (!summary) return no('argument', 'Nieznany rodzaj sprzątania.')
      tickets.set(ticketId, { summary, done: false })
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
