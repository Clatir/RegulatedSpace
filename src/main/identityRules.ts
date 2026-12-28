// adapted from RD src/main/identityRules.ts @ 36452d6
/**
 * The identity of this run, pure: decided in `start.ts` before anything reads a path. Imported by `start.ts` and the
 * tests only – never by `index.ts`, so the bundle of `start` stays one file that requires nothing but electron and Node
 * (scripts/check-code.mjs checks it).
 */
import type { Identity, IdentityKind } from '../shared/identity'

/** None of these ever changes: the installer and the shortcuts keep them. */
export const IDENTITIES: Record<IdentityKind, Pick<Identity, 'name' | 'appUserModelId'>> = {
  production: { name: 'RegulatedSpace', appUserModelId: 'app.regulatedspace.desktop' },
  development: { name: 'RegulatedSpace Dev', appUserModelId: 'app.regulatedspace.desktop.dev' },
  test: { name: 'RegulatedSpace Test', appUserModelId: 'app.regulatedspace.desktop.test' }
}

/** The installer's marker in the installation (the installer writes it, the uninstaller removes it). */
export const INSTALLED_MARKER = 'rs-installed'

export interface IdentityInput {
  isPackaged: boolean
  /** The installer's marker exists next to the app (resources/rs-installed). */
  markerExists: boolean
  /** RS_USER_DATA: a folder of app data given by a test. */
  userDataEnv: string | undefined
}

export function resolveIdentity(i: IdentityInput): Identity {
  const installed = i.isPackaged && i.markerExists
  const override = i.userDataEnv && i.userDataEnv.trim() ? i.userDataEnv : null
  const kind: IdentityKind = installed ? 'production' : override ? 'test' : 'development'
  return { kind, ...IDENTITIES[kind], updates: kind === 'production', installed, userDataOverride: override }
}
