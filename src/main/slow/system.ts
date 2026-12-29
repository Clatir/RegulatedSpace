/** Windows' own settings that can be changed and taken back (docs/kontrakty.md 5, D54). */
import type { RsApi } from '@shared/api'
import type { HelperLink } from '../helper'

type SystemApi = Pick<RsApi['slow'], 'system' | 'setSystem' | 'tryRefresh' | 'keepRefresh' | 'dropRefresh'>

const NOT_YET = { ok: false, code: 'nieznane', error: 'Ta część programu nie jest jeszcze gotowa.' } as const

export function createSystem(_d: { link: Pick<HelperLink, 'agent' | 'service'> }): SystemApi {
  return {
    system: async () => NOT_YET,
    setSystem: async () => NOT_YET,
    tryRefresh: async () => NOT_YET,
    keepRefresh: async () => NOT_YET,
    dropRefresh: async () => NOT_YET
  }
}
