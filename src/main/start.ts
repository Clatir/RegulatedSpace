// adapted from RD src/main/start.ts @ 36452d6
/**
 * The first module of the main process: the identity of this run – name, folder of app data, AppUserModelId – is fixed
 * here, before anything reads a path. Only then the rest of the program is loaded, synchronously. Imports nothing but
 * electron and Node modules (and the pure identityRules, bundled into this file); scripts/check-code.mjs checks the
 * built file.
 */
import { app } from 'electron'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { INSTALLED_MARKER, resolveIdentity } from './identityRules'

const identity = resolveIdentity({
  isPackaged: app.isPackaged,
  markerExists: app.isPackaged && existsSync(join(process.resourcesPath, INSTALLED_MARKER)),
  userDataEnv: process.env.RS_USER_DATA
})

app.setName(identity.name)
app.setPath('userData', identity.userDataOverride ?? join(app.getPath('appData'), identity.name))
app.setPath('sessionData', app.getPath('userData'))
app.setPath('crashDumps', join(app.getPath('userData'), 'crashes'))
if (process.platform === 'win32') app.setAppUserModelId(identity.appUserModelId)
;(globalThis as { __rsIdentity?: unknown }).__rsIdentity = identity
// A computed path: the bundler leaves it to Node instead of inlining the rest of the program here.
require(join(__dirname, 'index.js'))
