/** Uninstalling several programs, one after another (docs/kontrakty.md 7, D53). */
import type { ProgramsApi } from '@shared/programs'

type QueueApi = Pick<ProgramsApi, 'uninstallMany' | 'stopQueue' | 'queue' | 'onQueue'>

export function createQueue(_d: { uninstall: ProgramsApi['uninstall'] }): QueueApi {
  return {
    uninstallMany: async () => ({ ok: false, code: 'nieznane', error: 'Ta część programu nie jest jeszcze gotowa.' }),
    stopQueue: async () => undefined,
    queue: async () => [],
    onQueue: () => () => undefined
  }
}
