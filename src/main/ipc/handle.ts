/**
 * The one way a call of `window.rs` reaches the main process: only from the program's own window, and only with
 * arguments of the expected shape – the page is not trusted with either.
 */
import type { IpcMain, IpcMainInvokeEvent } from 'electron'
import type { z } from 'zod'
import type { Channel } from '@shared/channels'
import { systemError } from '@shared/systemErrors'

export type Handle = <S extends z.ZodType<unknown[]>>(channel: Channel, args: S, run: (...args: z.output<S>) => unknown) => void

export interface HandleDeps {
  ipcMain: Pick<IpcMain, 'handle'>
  /** The call comes from the main frame of the program's window. */
  isOurs: (e: IpcMainInvokeEvent) => boolean
  log: (message: string, detail?: unknown) => void
}

/** The log is sent on by hand when something is wrong: it says what failed, not whose file it was. */
const withoutPaths = (text: string): string => text.replace(/(?:[A-Za-z]:|\\)\\[^\n"”]*/g, '[ścieżka]')

/** The places in the program's own code stay: they say where it failed. */
function described(error: unknown): unknown {
  if (!(error instanceof Error)) return withoutPaths(String(error))
  const said = new Error(withoutPaths(error.message))
  const frames = (error.stack ?? '').split('\n').filter((line) => /^\s+at /.test(line))
  said.stack = [`${error.name}: ${said.message}`, ...frames].join('\n')
  return said
}

export function createHandle(d: HandleDeps): Handle {
  return (channel, args, run) => {
    d.ipcMain.handle(channel, async (e, ...raw: unknown[]) => {
      if (!d.isOurs(e)) {
        d.log(`odrzucono wywołanie ${channel} spoza okna programu`)
        throw new Error('Odrzucono polecenie spoza okna programu.')
      }
      const parsed = args.safeParse(raw)
      if (!parsed.success) {
        d.log(`złe argumenty wywołania ${channel}`, parsed.error.issues)
        throw new Error('Nieprawidłowe polecenie.')
      }
      try {
        const answer = await run(...(parsed.data as Parameters<typeof run>))
        const no = answer as { ok?: unknown; error?: unknown; code?: unknown } | null | undefined
        if (typeof no === 'object' && no?.ok === false) d.log(`odmowa ${channel}${typeof no.code === 'string' ? ` (${no.code})` : ''}: ${withoutPaths(String(no.error))}`)
        return answer
      } catch (error) {
        d.log(`błąd wywołania ${channel}`, described(error))
        const said = systemError(error)
        throw said ? new Error(said) : error
      }
    })
  }
}
