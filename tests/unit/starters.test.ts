/** „Co uruchamia program” (docs/kontrakty.md 5): the same file is certain, another file of the same program only a hint. */
import { describe, expect, it } from 'vitest'
import type { ServiceEntry, StartupEntry, TaskEntry } from '../../src/shared/slow'
import { hasFileName, startersOf, type StarterLists } from '../../src/shared/starters'

const GAME = 'C:\\Program Files\\Gra\\gra.exe'
const entry = { publisher: null, protected: null, changeId: null }
const startup = (name: string, program: string | null, o: Partial<StartupEntry> = {}): StartupEntry => ({ ...entry, id: `run-user:${name}`, name, program, source: 'run-user', command: program ?? name, enabled: true, delayMinutes: null, gone: false, ...o })
const task = (path: string, program: string | null, o: Partial<TaskEntry> = {}): TaskEntry => ({ ...entry, id: `task:${path}`, name: path.slice(path.lastIndexOf('\\') + 1), path, program, command: program, enabled: true, running: false, hidden: false, microsoft: false, atStart: true, lastRun: null, nextRun: null, ...o })
const service = (key: string, program: string | null, o: Partial<ServiceEntry> = {}): ServiceEntry => ({ ...entry, id: `service:${key}`, key, name: key, program, description: null, start: 'auto', triggered: false, running: true, pid: null, windows: false, changeable: 'tak', why: null, ...o })
const lists = (o: Partial<StarterLists>): StarterLists => ({ startup: [], tasks: [], services: [], ...o })

/** One installed program with a folder of its own; what lies elsewhere is nobody's. */
const owner = (path: string): string | null => (path.toLowerCase().startsWith('c:\\program files\\gra\\') ? 'win:Gra' : null)
const told = (program: string | null, o: Partial<StarterLists>, service: string | null = null) => startersOf({ program, service }, lists(o), owner).map((s) => [s.kind, s.entry.id, s.how])

describe('startersOf', () => {
  it('the same file is certain whatever the case of its letters, and comes before other files of the program', () => {
    expect(
      told(GAME, {
        startup: [startup('Aktualizator', 'C:\\Program Files\\Gra\\aktualizator.exe'), startup('Gra', 'c:\\PROGRAM FILES\\gra\\GRA.EXE'), startup('Inny', 'C:\\Program Files\\Inny\\inny.exe')],
        tasks: [task('\\Gra\\Sprawdź', GAME)],
        services: [service('GraPomoc', 'C:\\Program Files\\Gra\\bin\\pomoc.exe')]
      })
    ).toEqual([
      ['startup', 'run-user:Gra', 'plik'],
      ['task', 'task:\\Gra\\Sprawdź', 'plik'],
      ['startup', 'run-user:Aktualizator', 'program'],
      ['service', 'service:GraPomoc', 'program']
    ])
  })

  it('what is switched off starts nothing; what only starts later still does', () => {
    expect(
      told(GAME, {
        startup: [startup('A', GAME, { enabled: false }), startup('B', GAME, { enabled: false, changeId: 'c1' }), startup('C', GAME, { enabled: false, changeId: 'c2', delayMinutes: 3 })],
        tasks: [task('\\D', GAME, { enabled: false })],
        services: [service('E', GAME, { start: 'disabled' }), service('F', GAME, { start: 'manual' })]
      }).map(([, id]) => id)
    ).toEqual(['run-user:C', 'service:F'])
  })

  it('the same name in another folder is another program', () => {
    expect(told(GAME, { startup: [startup('Kopia', 'D:\\Stare\\Gra\\gra.exe')] })).toEqual([])
  })

  it('an unknown file, or an entry with an unknown one, matches nothing', () => {
    expect(told(null, { startup: [startup('X', null)] })).toEqual([])
    expect(told(GAME, { startup: [startup('X', null)] })).toEqual([])
  })

  it('files of nobody known are not one program', () => {
    expect(told('C:\\Narzędzia\\a.exe', { startup: [startup('B', 'C:\\Narzędzia\\b.exe')] })).toEqual([])
  })

  it('a file that runs whatever it is told to is no certain match', () => {
    const host = 'C:\\Windows\\System32\\rundll32.exe'
    expect(told(host, { startup: [startup('Panel', host)] })).toEqual([['startup', 'run-user:Panel', 'wspolny']])
  })

  it('the process of a service is started by that service, and svchost says nothing about the others', () => {
    const svchost = 'C:\\Windows\\System32\\svchost.exe'
    const services = [service('Dhcp', svchost, { windows: true }), service('Spooler', svchost, { windows: true })]
    expect(told(svchost, { services }, 'service:Spooler')).toEqual([['service', 'service:Spooler', 'plik']])
    expect(told(svchost, { services })).toEqual([])
    expect(told(null, { services }, 'service:Spooler')).toEqual([['service', 'service:Spooler', 'plik']])
  })
})

it('interpreters and launchers of any version run whatever they are told to; an ordinary program does not', () => {
  const how = (file: string) => told(file, { startup: [startup('Cudze', file)] })[0]![2]
  for (const file of ['dotnet\\dotnet.exe', 'AutoHotkey\\v2\\AutoHotkey64.exe', 'AutoHotkey\\AutoHotkeyU64.exe', 'Python312\\python.exe', 'Python312\\python3.12.exe', 'Python312\\pythonw3.exe', 'WSL\\wsl.exe', 'nodejs\\node.exe']) expect([file, how(`C:\\Program Files\\${file}`)]).toEqual([file, 'wspolny'])
  for (const file of ['Python Editor\\python-editor.exe', 'Gra\\gra.exe']) expect([file, how(`C:\\Program Files\\${file}`)]).toEqual([file, 'plik'])
})

it('hasFileName: the file counts, not what the program calls itself; without a file only the name is left', () => {
  const row = (name: string, program: string | null) => ({ name, program })
  expect(hasFileName(row('Google Chrome', 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'), 'chrome')).toBe(true)
  expect(hasFileName(row('Gra', GAME), 'GRA.exe')).toBe(true)
  expect(hasFileName(row('chrome', 'C:\\Inny\\inny.exe'), 'chrome')).toBe(false)
  expect(hasFileName(row('System', null), 'System')).toBe(true)
  expect(hasFileName(row('megagra', null), 'gra')).toBe(false)
})
