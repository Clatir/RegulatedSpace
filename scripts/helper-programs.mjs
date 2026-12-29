/** What the measurement of a start uses of rs-agent.exe, as the beginnings of paths in helper/src. */
const MEASURES = [
  'Common/',
  'Agent/AgentStart.cs',
  'Inventory/BootRun.cs',
  'Inventory/BootRunWatch.cs',
  'Inventory/DiskMeter.cs',
  'Inventory/KnownProcesses.cs',
  'Inventory/ProcessState.cs',
  'Inventory/ProcessTable.cs',
  'Inventory/ServiceList.cs'
]
/**
 * The programs of the helper and the folders of helper/src each is made of, in the order they are built. One list for the
 * build (build-helper.mjs) and for the checks of the code (check-code.mjs): what goes into a program is what gets checked.
 * rs-agent comes with the window; the copy of it rs-setup installs only measures a start of Windows, so of its sources only
 * those that do it (`installed`) count into the version of the helper. tests/unit/boot-run.test.ts keeps that list whole.
 */
export const PROGRAMS = [
  { name: 'rs-service', title: 'RegulatedSpace – usługa pomocnika', dirs: ['Common', 'Ntfs', 'Service'], manifest: 'user' },
  { name: 'rs-admin', title: 'RegulatedSpace – operacja za Twoją zgodą', dirs: ['Common', 'Admin'], manifest: 'admin' },
  { name: 'rs-agent', title: 'RegulatedSpace – program pomocniczy okna', dirs: ['Common', 'Walk', 'Inventory', 'Files', 'Agent'], installed: MEASURES, manifest: 'user' },
  { name: 'rs-setup', title: 'RegulatedSpace – instalacja pomocnika', dirs: ['Common', 'Setup'], manifest: 'admin', carries: ['rs-service', 'rs-admin', 'rs-agent'] }
]
