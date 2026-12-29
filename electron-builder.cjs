// adapted from RD electron-builder.cjs @ 36452d6
/**
 * electron-builder: one installer for this user only – one click, no choice of folder, no administrator rights, a fixed
 * nsis.guid (its uninstall entry and its mutex are named by it). Two programs of the helper go to resources/helper: the
 * agent, which runs as the user, and the setup of the service, which asks Windows for consent by itself.
 */
const { existsSync } = require('node:fs')
const { join } = require('node:path')

const product = 'RegulatedSpace'
const helper = ['rs-agent.exe', 'rs-setup.exe']

module.exports = {
  appId: 'app.regulatedspace.desktop',
  productName: product,
  executableName: product,
  // app.getName() (the uninstaller's name) comes from the packaged package.json; the identity is set by start.ts.
  extraMetadata: { productName: product },
  copyright: 'Copyright © 2026 RegulatedSpace',
  directories: { output: 'release', buildResources: 'resources' },
  // Everything is bundled by electron-vite into out/ (all libraries are devDependencies), so the package contains no
  // node_modules and no native modules.
  files: ['out/**', 'package.json', '!**/*.map'],
  extraResources: [
    { from: 'build/helper', to: 'helper', filter: helper.flatMap((f) => [f, `${f}.config`]) },
    // PresentMon travels inside rs-setup.exe, and its licence has to go with it.
    { from: 'src/shared/licenses', to: 'licencje', filter: ['*.txt'] }
  ],
  asar: true,
  npmRebuild: false,
  nodeGypRebuild: false,
  buildDependenciesFromSource: false,
  electronLanguages: ['pl', 'en-US'],
  win: {
    icon: 'resources/icon.ico',
    target: [{ target: 'nsis', arch: ['x64'] }]
  },
  nsis: {
    artifactName: 'RegulatedSpace-Setup.${ext}',
    oneClick: true,
    perMachine: false,
    allowToChangeInstallationDirectory: false,
    guid: '6E75BA91-33EF-4354-9C84-99104F99902B',
    installerLanguages: ['pl_PL'],
    language: '1045',
    uninstallDisplayName: product,
    createStartMenuShortcut: true,
    // The shortcut directly in Programs (no subfolder – that would make a second entry in Start).
    menuCategory: false,
    createDesktopShortcut: true,
    shortcutName: product,
    deleteAppDataOnUninstall: false,
    include: 'resources/installer.nsh'
  },
  // An installer without the helper would install and then never scan a disk: electron-builder itself only warns.
  beforePack: async (context) => {
    if (context.electronPlatformName !== 'win32') return
    const missing = helper.filter((f) => !existsSync(join(__dirname, 'build', 'helper', f)))
    if (missing.length) throw new Error(`Brak w build/helper: ${missing.join(', ')} – najpierw npm run build:helper`)
    const { notCarried } = await import('./scripts/presentmon.mjs')
    const without = notCarried()
    if (without) throw new Error(without)
  },
  // Updates come from the app's own code (src/main/update), not electron-updater: no app-update.yml.
  publish: null
}
