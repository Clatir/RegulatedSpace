/**
 * The programs of the helper and the folders of helper/src each is made of, in the order they are built. One list for the
 * build (build-helper.mjs) and for the checks of the code (check-code.mjs): what goes into a program is what gets checked.
 */
export const PROGRAMS = [
  { name: 'rs-service', title: 'RegulatedSpace – usługa pomocnika', dirs: ['Common', 'Ntfs', 'Service'], manifest: 'user' },
  { name: 'rs-admin', title: 'RegulatedSpace – operacja za Twoją zgodą', dirs: ['Common', 'Admin'], manifest: 'admin' },
  { name: 'rs-setup', title: 'RegulatedSpace – instalacja pomocnika', dirs: ['Common', 'Setup'], manifest: 'admin', carries: ['rs-service', 'rs-admin'] },
  { name: 'rs-agent', title: 'RegulatedSpace – program pomocniczy okna', dirs: ['Common', 'Walk', 'Inventory', 'Files', 'Agent'], manifest: 'user' }
]
