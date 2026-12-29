import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import type { HelperStatus } from '../../src/shared/api'
import type { HelperEvent } from '../../src/shared/protocol'
import { createHelper } from '../../src/main/helper'

const FAKE = resolve('tests/fakes/fake-agent.mjs')
const dirs: string[] = []
const open: ReturnType<typeof createHelper>[] = []

function start(env: Record<string, string> = {}, agentPath = FAKE): ReturnType<typeof createHelper> {
  const dir = mkdtempSync(join(tmpdir(), 'rs-helper-'))
  dirs.push(dir)
  for (const k of Object.keys(process.env)) if (k.startsWith('RS_FAKE_')) delete process.env[k]
  Object.assign(process.env, { RS_FAKE_DIR: dir, ...env })
  const h = createHelper({ agentPath, userData: dir, log: () => undefined })
  open.push(h)
  return h
}

afterEach(async () => {
  for (const h of open.splice(0)) await h.dispose!()
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true })
})

describe('window.rs.helper', () => {
  it('stan pomocnika pochodzi od agenta', async () => {
    expect(await start().status()).toEqual({ agent: 'running', helper: { state: 'ready', installed: '2', bundled: '2', detail: null }, note: null })
    expect((await start({ RS_FAKE_HELPER: 'error' }).status()).helper).toMatchObject({ state: 'error', detail: 'Usługa nie odpowiada.' })
    expect((await start({ RS_FAKE_HELPER: 'newer' }).status()).helper).toMatchObject({ state: 'newer', installed: '3', bundled: '2', detail: expect.stringContaining('Zaktualizuj program na tym koncie') as unknown })
  })

  it('bez agenta nie zgaduje, czy pomocnik jest', async () => {
    const s = await start({}, '/nie/ma/rs-agent.exe').status()
    expect(s).toMatchObject({ agent: 'missing', helper: null })
    expect(s.note).toContain('rs-agent.exe')
  })

  it('instalacja i odinstalowanie zmieniają stan i mówią o tym oknu', async () => {
    const h = start({ RS_FAKE_HELPER: 'missing' })
    const seen: HelperStatus[] = []
    h.onStatus((s) => seen.push(s))
    expect((await h.status()).helper?.state).toBe('missing')
    expect(await h.install()).toEqual({ ok: true, value: undefined })
    expect(seen.at(-1)?.helper?.state).toBe('ready')
    expect(await h.remove()).toEqual({ ok: true, value: { activeChanges: 1, left: [] } })
    expect(seen.at(-1)?.helper?.state).toBe('missing')
  })

  it('niepoliczone zmiany i odłożony folder po usunięciu są osobną odpowiedzią', async () => {
    const folder = 'C:\\ProgramData\\RegulatedSpace.obcy-1a2b3c4d'
    const r = await start({ RS_FAKE_KEPT: 'unknown', RS_FAKE_LEFT: folder }).remove()
    expect(r).toEqual({ ok: true, value: { activeChanges: null, left: [folder] } })
  })

  it('odrzucone okno zgody to odmowa z kodem „zgoda”', async () => {
    const h = start({ RS_FAKE_HELPER: 'missing', RS_FAKE_CONSENT: 'deny' })
    expect(await h.install()).toMatchObject({ ok: false, code: 'zgoda' })
    expect((await h.status()).helper?.state).toBe('missing')
  })

  it('po zakończeniu agenta okno dostaje nowy stan', async () => {
    const h = start({ RS_FAKE_CRASH_MS: '300' })
    const seen: HelperStatus[] = []
    h.onStatus((s) => seen.push(s))
    await h.status()
    await new Promise<void>((done) => h.link.onGone(done))
    expect(seen.at(-1)).toEqual({ agent: 'starting', helper: null, note: null })
  })
})

describe('połączenie dla innych części', () => {
  it('polecenie usługi idzie przez agenta, a zdarzenia skanu wracają', async () => {
    const file = join(mkdtempSync(join(tmpdir(), 'rs-scan-')), 'x.rss')
    dirs.push(resolve(file, '..'))
    writeFileSync(file, 'RSSCAN01')
    const h = start({ RS_FAKE_SCAN: file })
    const events: HelperEvent[] = []
    const over = new Promise<void>((done) => h.link.onEvent((e) => (events.push(e), e.type === 'scan.done' && done())))
    const r = await h.link.service('scan.start', { letter: 'C' })
    expect(r).toMatchObject({ ok: true })
    await over
    expect(events.map((e) => e.type)).toEqual(['scan.progress', 'scan.progress', 'scan.progress', 'scan.done'])
    expect(events.every((e) => e.scanId === r.scanId)).toBe(true)
    expect(await h.link.service('scan.release', { scanId: r.scanId })).toMatchObject({ ok: true })
  })

  it('nieznane polecenie i odmowa usługi wracają bez zmian', async () => {
    const h = start()
    expect(await h.link.service('delete', { path: 'C:\\Users\\Test' })).toMatchObject({ ok: false, code: 'nieznane' })
    expect(await h.link.service('scan.start', { letter: 'C:' })).toMatchObject({ ok: false, code: 'argument' })
    expect(await h.link.agent('volumes')).toMatchObject({ ok: true })
  })
})
