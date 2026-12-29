// The made-up settings of Windows for tests/fakes/slow-data.mjs: two monitors, power, hibernation and what wakes the computer.
// They change as with the real helper: one change of a thing in force at a time, and a refresh rate first on trial. Every name
// and number here is invented; only the plans of Windows are real.
//
//   RS_FAKE_POWER=jeden|serwer   a laptop with Modern Standby has one plan; a server runs the fast one, so it has no mode
//   RS_FAKE_SYSTEM=brak          nothing of it could be read
//   RS_FAKE_HIBERNATION=wyl|nie  hibernation is off; this computer has none
//   RS_FAKE_TRIAL_MS=<ms>        how long a refresh rate is on trial (15 s)
//   RS_FAKE_LAPTOP, RS_FAKE_QUIET as in diagnosis-data.mjs
const GB = 1024 ** 3

export const PLANS = { balanced: '381b4222-f694-41f0-9685-ff5bb260df2e', fast: '8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c', saving: 'a1841308-3541-4fab-bc81-f71556f20b4a' }
const NAMES = { [PLANS.balanced]: 'Zrównoważony', [PLANS.fast]: 'Wysoka wydajność', [PLANS.saving]: 'Oszczędzanie energii' }
const MODES = { oszczedny: 'oszczędny', zrownowazony: 'zrównoważony', wydajny: 'wydajny' }
export const SCREEN = '\\\\?\\DISPLAY#ZMY0027#5&1a2b3c4d&0&UID4352'

/** `changes` and `made` are those of slow-data.mjs: „Cofnij” is the same for every change. `facts`: what „Co zamula” says above its tabs. */
export function createSystemData(env, { changes, made, undo, fail, facts }) {
  const laptop = !!env.RS_FAKE_LAPTOP
  const screens = [
    { id: SCREEN, name: 'Zmyślony Monitor 27', width: 2560, height: 1440, hz: env.RS_FAKE_QUIET ? 144 : 60, choices: [144, 120, 100, 60], dynamic: false },
    { id: '\\\\?\\DISPLAY#ZMY0022#5&1a2b3c4d&0&UID4353', name: 'Zmyślony Monitor 22', width: 1920, height: 1080, hz: 60, choices: [60], dynamic: false }
  ]
  let plan = env.RS_FAKE_POWER === 'serwer' ? PLANS.fast : PLANS.balanced
  const mode = { prad: 'zrownowazony', bateria: 'oszczedny' }
  const source = laptop ? 'bateria' : 'prad'
  const hibernation = { on: !env.RS_FAKE_HIBERNATION, possible: env.RS_FAKE_HIBERNATION !== 'nie', fileBytes: env.RS_FAKE_HIBERNATION ? null : 6.4 * GB, fastStart: !env.RS_FAKE_HIBERNATION }
  const wake = [
    { id: 'HID\\VID_1234&PID_0001&MI_00\\7&1a2b3c4d&0&0000', name: 'Klawiatura HID', model: 'Zmyślona Klawiatura', armed: true },
    { id: 'HID\\VID_1234&PID_0002\\7&2b3c4d5e&0&0000', name: 'Mysz zgodna z HID', model: 'Zmyślona Mysz', armed: true },
    { id: 'HID\\VID_1234&PID_0002\\7&3c4d5e6f&0&0000', name: 'Mysz zgodna z HID', model: 'Zmyślona Mysz', armed: true },
    { id: 'PCI\\VEN_1234&DEV_0003\\4&4d5e6f70&0&00E0', name: 'Zmyślona karta sieciowa', model: null, armed: false }
  ]

  const told = (value) => {
    facts.powerPlan = NAMES[plan]
    return value
  }
  told()

  /** As SystemChanges.cs: the change in force is taken back first, and choosing what was there before it is that alone. */
  const set = (what, target, name, now, wanted, summary, put, already) => {
    const older = changes.find((c) => c.target === target && c.state === 'active')
    if (now() === wanted) return fail('odmowa', already)
    if (older) {
      undo(older.id)
      if (now() === wanted) return { ok: true, change: { ...older } }
    }
    const before = now()
    put(wanted)
    return made(what, { id: target, name }, summary(before), null, () => put(before))
  }
  const service = {
    plan: ({ plan: id }) => (NAMES[id] ? set('power', 'power:plan', 'Plan zasilania', () => plan, id, (b) => `Plan zasilania: „${NAMES[id]}” zamiast „${NAMES[b]}”.`, (v) => told((plan = v)), 'Ten plan zasilania jest już włączony.') : fail('brak', 'Nie ma takiego planu zasilania. Odśwież listę.')),
    mode: ({ mode: id }) => set('power', `power:mode:${source}`, 'Tryb zasilania', () => mode[source], id, (b) => `Tryb zasilania${laptop ? ' przy pracy z baterii' : ''}: ${MODES[id]} zamiast: ${MODES[b]}.`, (v) => (mode[source] = v), 'Ten tryb zasilania jest już włączony.'),
    hibernation: ({ on }) =>
      set('hibernation', 'hibernation', 'Hibernacja', () => hibernation.on, on, () => (on ? 'Hibernacja jest włączona.' : 'Hibernacja jest wyłączona, a plik hiberfil.sys zniknął z dysku. Szybkie uruchamianie Windowsa też nie działa.'), (v) => Object.assign(hibernation, { on: v, fileBytes: v ? 6.4 * GB : null, fastStart: v }), 'Hibernacja jest już taka.'),
    wake: ({ device }) => {
      const d = wake.find((x) => x.id === device)
      if (!d) return fail('brak', 'Nie ma teraz takiego urządzenia. Odśwież listę.')
      return set('wake', `wake:${d.id}`, d.name, () => d.armed, false, () => `Urządzenie „${d.name}”${d.model ? ` (${d.model})` : ''} nie budzi już komputera.`, (v) => (d.armed = v), 'To urządzenie nie budzi komputera.')
    }
  }

  const TRIAL_MS = Number(env.RS_FAKE_TRIAL_MS) || 15_000
  let trial = null
  const back = () => {
    if (trial) trial.screen.hz = trial.before
    clearTimeout(trial?.timer)
    trial = null
  }
  const attempt = ({ display, hz }, from) => {
    const screen = screens.find((s) => s.id === display)
    if (trial) return fail('zajete', 'Trwa już próba innego odświeżania. Zostaw je albo przywróć poprzednie.')
    if (!screen) return fail('brak', 'Nie ma teraz takiego monitora. Podłącz go i odśwież listę.')
    if (from !== undefined && screen.hz !== from) return fail('zmienione', 'Odświeżanie tego monitora zmienił potem ktoś inny (Ty w Windowsie albo inny program), więc RegulatedSpace niczego nie ruszył.')
    if (!screen.choices.includes(hz)) return fail('odmowa', `Przy tej rozdzielczości Windows nie ma dla tego monitora odświeżania ${hz} Hz.`)
    trial = { screen, before: screen.hz, timer: setTimeout(back, TRIAL_MS) }
    screen.hz = hz
    return { ok: true, display, hz, before: trial.before, until: Date.now() + TRIAL_MS }
  }

  return {
    service: (call) => (call.cmd === 'system.set' ? service[call.what](call) : null),
    /** What „Diagnoza” read, with what was changed since. */
    joined: (r) => (r.displays ? { ...r, displays: r.displays.map((d, i) => ({ ...d, hz: screens[i].hz })), powerMode: laptop ? mode.bateria : mode.prad, savingPlan: plan === PLANS.saving } : r),
    agent(m) {
      switch (m.cmd) {
        case 'system.settings': {
          if (env.RS_FAKE_SYSTEM === 'brak') return { ok: true, plans: null, mode: null, displays: null, hibernation: null, wake: null, gaps: ['Nie udało się odczytać planów zasilania.', 'Nie udało się odczytać trybu zasilania.', 'Nie udało się odczytać ustawień monitora.', 'Nie udało się odczytać, czy hibernacja jest włączona.', 'Nie udało się odczytać, które urządzenia mogą obudzić komputer.'] }
          if (m.only === 'displays') return { ok: true, displays: screens, gaps: [] }
          const works = plan === PLANS.balanced
          const plans = Object.entries(NAMES).filter(([id]) => env.RS_FAKE_POWER !== 'jeden' || id === plan)
          return {
            ok: true,
            plans: plans.map(([id, name]) => ({ id, name, active: id === plan })),
            mode: { now: works ? mode[source] : null, choices: works ? Object.keys(MODES) : [], source: laptop ? source : null, other: laptop && works ? mode.prad : null },
            displays: screens,
            hibernation,
            wake: env.RS_FAKE_POWER === 'serwer' ? [] : wake,
            gaps: []
          }
        }
        case 'display.try':
          return attempt(m)
        case 'display.set':
          return attempt(m, m.from)
        case 'display.keep': {
          if (!trial) return fail('brak', 'Minęło 15 sekund bez odpowiedzi, więc wróciło poprzednie odświeżanie.')
          const { screen, before, timer } = trial
          clearTimeout(timer)
          trial = null
          return { ok: true, display: screen.id, before, after: screen.hz }
        }
        case 'display.drop':
          back()
          return { ok: true }
        default:
          return null
      }
    }
  }
}
