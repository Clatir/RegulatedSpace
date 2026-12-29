// The measurement of the next start of the made-up computer (docs/kontrakty.md 10, D51), for tests/fakes/fake-agent.mjs. Every
// launch of the program is a new agent, so what waits is kept in a file beside the results, as the service keeps it.
//
//   RS_FAKE_SIGNIN=<how>   somebody signed in again before this launch: `tak` = the measurement is done, `trwa` = it goes on
//                          for RS_FAKE_SIGNIN_MS more (default 4000), `ciecie` = it was cut off, `zostaje` = it was cut off
//                          and Windows lets go of its task only at the second try
//   RS_FAKE_CLOCK          the clock of Windows was set while it measured
//   RS_FAKE_CALM=<ms>      when the computer calmed down; 0 = it did not within five minutes
//   RS_FAKE_OLD            a helper that knows nothing of it
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { randomBytes } from 'node:crypto'

const MB = 1024 ** 2
const PF = 'C:\\Program Files'
const CUT = 'Pomiar startu urwał się przed końcem, na przykład przez wylogowanie albo wyłączenie komputera, więc nie ma z niego wyniku. Możesz zmierzyć następny start jeszcze raz.'

const LEFT = 'Zadania po poprzednim pomiarze startu nie udało się usunąć z Harmonogramu zadań Windowsa, więc następnego nie można jeszcze zamówić.'

/** What is made up is the same on every run: a slow client of games, a browser of many processes, and services. */
export function bootRun(at, calmMs, clockSet = false) {
  const lengthMs = calmMs === null ? 303_000 : calmMs + 30_000
  const noise = (t, k) => ((t / 1000) * 7919 * k) % 9
  const points = []
  for (let t = 4000; t <= lengthMs; t += 1000) {
    const busy = calmMs === null || t < calmMs
    const wave = calmMs === null ? 22 + noise(t, 3) * 2 : 88 - 60 * (t / calmMs)
    points.push({ t, cpu: busy ? Math.min(100, Math.round(wave + noise(t, 1))) : Math.round(noise(t, 1) / 2), disk: busy ? Math.min(100, Math.round(wave * 0.9 + noise(t, 5) * 2)) : Math.round(noise(t, 5) / 3) })
  }
  const row = (pid, name, program, cpuMs, read, written, more = {}) => ({ pid, born: `1340000000000${pid}`, name, program, cpuMs, readBytes: Math.round(read * MB), writtenBytes: Math.round(written * MB), memory: 180 * MB, startedMs: pid * 2, ended: false, services: [], ...more })
  // Everything counts from the first reading then, and what ran at it has no beginning.
  const first = clockSet ? 3000 : 0
  const since = (r) => ({ ...r, startedMs: r.startedMs === null || r.startedMs < first ? null : r.startedMs - first })
  const browser = `${PF}\\Przeglądarka\\przegladarka.exe`
  return {
    format: 1,
    savedAt: at + lengthMs,
    at: clockSet ? null : at,
    startedAt: clockSet ? null : at - 21_000,
    startKind: clockSet ? null : 'pelny',
    firstMs: clockSet ? null : 3000,
    calmMs: calmMs === null ? null : calmMs - first,
    lengthMs: lengthMs - first,
    cores: 8,
    points: points.map((p) => ({ ...p, t: p.t - first })),
    rows: [
      // The one that still runs in slow-data.mjs.
      row(1012, 'Gwiazdozbiór – klient gier', `${PF} (x86)\\Gwiazdozbiór\\gwiazdozbior.exe`, 48_300, 912, 4, { born: String(133_800_000_000_000_003) }),
      row(3010, 'Zmyślona przeglądarka', browser, 21_400, 340, 61),
      row(3020, 'Zmyślona przeglądarka', browser, 9100, 120, 2),
      row(3030, 'Zmyślona przeglądarka', browser, 4200, 44, 1, { ended: true }),
      row(1204, 'Proces hosta dla usług systemu Windows', 'C:\\Windows\\System32\\svchost.exe', 17_900, 1430, 210, { startedMs: null, services: ['Windows Update', 'Usługa inteligentnego transferu w tle'] }),
      row(4100, 'Panel drukarki', `${PF}\\Drukarka domowa\\panel.exe`, 15_200, 610, 12),
      row(4, 'System', null, 12_800, 90, 300, { startedMs: null }),
      row(4200, 'Czat głosowy', 'C:\\Users\\Test\\AppData\\Local\\Czat głosowy\\czat.exe', 8800, 205, 9),
      row(4300, 'Instalator aktualizacji', `${PF}\\Drukarka domowa\\aktualizator.exe`, 6100, 77, 30, { ended: true }),
      row(4400, 'Notatki na pulpicie', `${PF}\\Notatki na pulpicie\\notatki.exe`, 1900, 30, 1),
      row(4500, 'Eksplorator Windows', 'C:\\Windows\\explorer.exe', 1500, 60, 3),
      row(4600, 'Zegar', `${PF}\\Zegar\\zegar.exe`, 300, 2, 0)
    ].map(since),
    gaps: clockSet ? ['W trakcie pomiaru przestawiono zegar Windowsa, więc nie wiadomo, kiedy było zalogowanie. Czas liczy się od pierwszego odczytu.'] : []
  }
}

export function createBootData(env) {
  if (!env.RS_USER_DATA) return { service: () => null }
  const kept = join(env.RS_USER_DATA, 'udawana-usluga-start.json')
  const none = { id: null, armedAt: null, trouble: null }
  let holds = env.RS_FAKE_SIGNIN === 'zostaje' ? 1 : 0
  let order = none
  try {
    order = JSON.parse(readFileSync(kept, 'utf8'))
  } catch {
    // Nothing was asked for yet.
  }
  let runs = false
  const keep = (next) => {
    order = next
    mkdirSync(env.RS_USER_DATA, { recursive: true })
    writeFileSync(kept, JSON.stringify(order))
  }
  const measured = () => {
    const calm = env.RS_FAKE_CALM === undefined ? 74_000 : Number(env.RS_FAKE_CALM) || null
    const folder = join(env.RS_USER_DATA, 'boot-run')
    mkdirSync(folder, { recursive: true })
    writeFileSync(join(folder, `${order.id}.json`), JSON.stringify({ ...bootRun(Date.now() - 6 * 60_000, calm, !!env.RS_FAKE_CLOCK), savedAt: Date.now() }))
    runs = false
    keep(none)
  }
  let timer = null
  if (order.id && env.RS_FAKE_SIGNIN) {
    if (env.RS_FAKE_SIGNIN === 'tak') measured()
    else if (env.RS_FAKE_SIGNIN === 'ciecie') keep({ ...none, trouble: CUT })
    else if (env.RS_FAKE_SIGNIN === 'zostaje') keep({ ...none, trouble: LEFT })
    else {
      runs = true
      timer = setTimeout(measured, Number(env.RS_FAKE_SIGNIN_MS ?? 4000))
    }
  }
  const state = () => ({ ok: true, armed: order.id !== null && !runs, armedAt: order.armedAt, running: runs, trouble: order.trouble, left: order.trouble === LEFT })
  return {
    /** The answer of the service, null = not a command of the measurement. */
    service(call) {
      if (!call?.cmd?.startsWith('bootrun.')) return null
      if (env.RS_FAKE_OLD) return { ok: false, code: 'nieznane', error: 'Pomocnik nie zna takiego polecenia.' }
      if (call.cmd === 'bootrun.arm') {
        if (runs) return { ok: false, code: 'zajete', error: 'Pomiar startu właśnie trwa. Następny zamówisz, gdy się skończy.' }
        if (!order.id) keep({ id: randomBytes(16).toString('hex'), armedAt: Date.now(), trouble: null })
      } else if (call.cmd === 'bootrun.disarm') {
        if (order.trouble === LEFT && holds-- > 0) return { ok: false, code: 'blad', error: 'Zadania pomiaru startu nie udało się usunąć z Harmonogramu zadań Windowsa. Spróbuj jeszcze raz.' }
        clearTimeout(timer)
        runs = false
        keep(none)
        rmSync(kept, { force: true })
      } else if (call.cmd !== 'bootrun.state') return null
      return state()
    }
  }
}
