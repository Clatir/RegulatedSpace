/** The measurement of the next start of Windows (docs/kontrakty.md 5, D51). */
import type { RsApi } from '@shared/api'
import type { HelperLink } from '../helper'

type BootRunApi = Pick<RsApi['slow'], 'bootRun' | 'armBootRun'>

const NOT_YET = { ok: false, code: 'nieznane', error: 'Ta część programu nie jest jeszcze gotowa.' } as const

export function createBootRun(_d: { link: Pick<HelperLink, 'agent' | 'service'> }): BootRunApi {
  return { bootRun: async () => NOT_YET, armBootRun: async () => NOT_YET }
}
