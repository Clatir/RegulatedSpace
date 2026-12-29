/**
 * A small file of the program's own data. Held by another program for longer than a moment it is not taken for empty, so
 * nothing is written over it; a damaged one is put aside and starts anew.
 */
import { copyFileSync, readFileSync } from 'node:fs'
import { basename } from 'node:path'
import type { z } from 'zod'
import { retriedSync, writeFileAtomic } from './atomic'

export interface JsonFile<T> {
  get(): T
  /** false = another program holds the file, so `get` gives nothing that was in it. */
  ready(): boolean
  /** Where the copy of a damaged file lies that this run of the program has found; null = there was none. */
  damaged(): string | null
  /** Throws, changing nothing, while another program holds the file. */
  change(next: (now: T) => T): Promise<void>
}

/** `text`: how it is written down, when somebody else than this program reads it too. */
export function jsonFile<T>(o: { file: string; schema: z.ZodType<T>; empty: T; text?: (value: T) => string; log: (level: 'warn', msg: string, e?: unknown) => void }): JsonFile<T> {
  let value = o.empty
  let held = false
  let damaged: string | null = null
  const load = (attempts?: number): void => {
    let text: string
    try {
      text = retriedSync(() => readFileSync(o.file, 'utf8'), attempts)
    } catch (e) {
      held = (e as NodeJS.ErrnoException).code !== 'ENOENT'
      if (held) o.log('warn', `nie można teraz odczytać ${basename(o.file)}`, e)
      return
    }
    held = false
    try {
      value = o.schema.parse(JSON.parse(text.replace(/^\uFEFF/, '')))
    } catch (e) {
      const aside = o.file.replace(/(\.json)?$/, '.uszkodzone$1')
      damaged = aside
      o.log('warn', `${basename(o.file)} jest uszkodzony, zaczynam nowy; poprzedni: ${aside}`, e)
      try {
        copyFileSync(o.file, aside)
      } catch (again) {
        o.log('warn', 'nie udało się odłożyć uszkodzonego pliku', again)
      }
    }
  }
  load()
  return {
    get: () => {
      if (held) load(1)
      return value
    },
    ready: () => {
      if (held) load(1)
      return !held
    },
    damaged: () => damaged,
    change: async (next) => {
      if (held) load()
      if (held) throw new Error(`Inny program trzyma teraz plik ${basename(o.file)}.`)
      value = next(value)
      await writeFileAtomic(o.file, (o.text ?? JSON.stringify)(value))
    }
  }
}
