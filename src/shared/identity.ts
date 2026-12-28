// adapted from RD src/shared/identity.ts @ 36452d6
/**
 * Who this run of the program is: the installed exe is the production one („RegulatedSpace”); `npm start`, `electron .` and
 * win-unpacked are the development one („RegulatedSpace Dev”); a run without the installer's marker with RS_USER_DATA is
 * the test one („RegulatedSpace Test”). Each has its own name, folder of app data and AppUserModelId.
 */
export type IdentityKind = 'production' | 'development' | 'test'

export interface Identity {
  kind: IdentityKind
  /** The program's name: the folder of its app data and the title of its window. */
  name: string
  appUserModelId: string
  /** Checks and installs updates (production only). */
  updates: boolean
  /** The installed exe (app.isPackaged and the installer's marker). */
  installed: boolean
  /** The folder of app data given by RS_USER_DATA (tests); the installed exe stays production with it. */
  userDataOverride: string | null
}
