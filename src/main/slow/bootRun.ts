/**
 * The measurement of the next start of Windows (docs/kontrakty.md 10, D51): the service arms it and takes it back, the
 * agent writes the result into a folder of its own, and here it is read. The last two stay, to compare.
 */
import { readFile, readdir, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { z } from 'zod'
import type { Outcome, RsApi } from '@shared/api'
import type { BootRun, BootRunState } from '@shared/bootRun'
import type { HelperLink } from '../helper'

type BootRunApi = Pick<RsApi['slow'], 'bootRun' | 'armBootRun'>

export interface BootRunDeps {
  /** Where the agent writes: `boot-run` in the program's own folder of data. */
  dir: string
  link: Pick<HelperLink, 'service'>
  log(level: 'info' | 'warn' | 'error', msg: string, e?: unknown): void
}

const amount = z.number().nonnegative()
const Result: z.ZodType<BootRun> = z.object({
  format: z.literal(1),
  savedAt: amount,
  at: amount.nullable(),
  startedAt: amount.nullable(),
  startKind: z.enum(['pelny', 'szybki']).nullable(),
  firstMs: amount.nullable(),
  calmMs: amount.nullable(),
  lengthMs: amount,
  cores: z.number().int().positive(),
  points: z.array(z.object({ t: amount, cpu: amount, disk: amount.nullable() })),
  rows: z.array(
    z.object({
      pid: amount,
      born: z.string(),
      name: z.string(),
      program: z.string().nullable(),
      cpuMs: amount,
      readBytes: amount,
      writtenBytes: amount,
      memory: amount,
      startedMs: amount.nullable(),
      ended: z.boolean(),
      services: z.array(z.string()).nullable()
    })
  ),
  gaps: z.array(z.string())
})
const Said = z.object({ armed: z.boolean(), armedAt: amount.nullable(), running: z.boolean(), trouble: z.string().nullable(), left: z.boolean() })
type Said = z.output<typeof Said>

const DONE = /^[0-9a-f]{32}\.json$/
const BEGUN = /^[0-9a-f]{32}\.json\.part$/
const KEPT = 2
const UNREADABLE = 'Wyniku jednego z pomiarów startu nie da się odczytać, więc go tu nie ma. Zmierz start jeszcze raz.'

export function createBootRun(d: BootRunDeps): BootRunApi {
  const names = async (): Promise<string[]> => {
    try {
      return await readdir(d.dir)
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e
      return []
    }
  }
  const drop = async (files: readonly string[]): Promise<void> => {
    for (const f of files) await rm(join(d.dir, f), { force: true }).catch((e: unknown) => d.log('warn', 'nie udało się usunąć starego pomiaru startu', e))
  }

  const results = async (): Promise<{ runs: BootRun[]; broken: string[]; begun: string[] }> => {
    const all = await names()
    const runs: { file: string; run: BootRun }[] = []
    const broken: string[] = []
    for (const file of all.filter((f) => DONE.test(f))) {
      try {
        runs.push({ file, run: Result.parse(JSON.parse(await readFile(join(d.dir, file), 'utf8'))) })
      } catch (e) {
        // Taken away between the list and the reading: nothing is missing.
        if ((e as NodeJS.ErrnoException).code === 'ENOENT') continue
        d.log('warn', 'nie da się odczytać wyniku pomiaru startu', e)
        broken.push(file)
      }
    }
    runs.sort((a, b) => b.run.savedAt - a.run.savedAt)
    await drop(runs.slice(KEPT).map((r) => r.file))
    return { runs: runs.slice(0, KEPT).map((r) => r.run), broken, begun: all.filter((f) => BEGUN.test(f)) }
  }

  const ask = async (cmd: 'bootrun.state' | 'bootrun.arm' | 'bootrun.disarm'): Promise<Outcome<Said>> => {
    const r = await d.link.service(cmd)
    if (!r.ok) {
      const old = r.code === 'nieznane'
      return { ok: false, error: old ? 'Ten pomocnik nie umie jeszcze mierzyć startu. Zaktualizuj pomocnika w Ustawieniach.' : (r.error ?? 'Pomocnik nie odpowiedział.'), ...(r.code && { code: r.code }) }
    }
    const said = Said.safeParse(r)
    return said.success ? { ok: true, value: said.data } : { ok: false, error: 'Odpowiedź pomocnika jest nieczytelna.' }
  }

  const state = async (said: Outcome<Said>, tidy: boolean): Promise<BootRunState> => {
    let found = await results()
    const now = said.ok ? said.value : { armed: false, armedAt: null, running: false, trouble: null, left: false }
    // One that has begun is left alone while it may still be written to; nobody else ever finishes it. While its task is
    // there, this file is also what keeps the next sign-in from being measured.
    if (said.ok && !now.armed && !now.running && !now.left) {
      for (const file of found.begun) {
        // The agent leaves here what broke it; one that was cut off left nothing, or the first part of a result.
        const why = await readFile(join(d.dir, file), 'utf8').catch(() => '')
        if (why.trim() && !why.startsWith('{')) d.log('warn', `pomiar startu przerwał błąd: ${why.trim().slice(0, 2000)}`)
      }
      await drop(found.begun)
    }
    if (tidy) {
      await drop(found.broken)
      found = { ...found, broken: [] }
    }
    return { ...now, last: found.runs[0] ?? null, previous: found.runs[1] ?? null, trouble: now.trouble ?? (found.broken.length ? UNREADABLE : null), unread: said.ok ? null : said.error }
  }

  return {
    // The helper is asked first: a measurement that ends in between has its result in the folder by then.
    bootRun: async () => ({ ok: true, value: await state(await ask('bootrun.state'), false) }),
    armBootRun: async (on) => {
      const said = await ask(on ? 'bootrun.arm' : 'bootrun.disarm')
      return said.ok ? { ok: true, value: await state(said, true) } : said
    }
  }
}
