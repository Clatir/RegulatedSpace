/**
 * The one way a call of `window.rs` reaches the main process: only from the program's own window, and only with
 * arguments of the expected shape – the page is not trusted with either.
 */
import type { IpcMain, IpcMainInvokeEvent } from 'electron'
import type { z } from 'zod'
import type { Channel } from '@shared/channels'

export type Handle = <S extends z.ZodType<unknown[]>>(channel: Channel, args: S, run: (...args: z.output<S>) => unknown) => void

export interface HandleDeps {
  ipcMain: Pick<IpcMain, 'handle'>
  /** The call comes from the main frame of the program's window. */
  isOurs: (e: IpcMainInvokeEvent) => boolean
  log: (message: string, detail?: unknown) => void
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
        return await run(...(parsed.data as Parameters<typeof run>))
      } catch (error) {
        d.log(`błąd wywołania ${channel}`, error)
        throw error
      }
    })
  }
}
