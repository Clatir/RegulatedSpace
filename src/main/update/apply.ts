// adapted from FI src/main/update/apply.ts @ 61accf1
import { spawn } from 'node:child_process'
import { dirname } from 'node:path'

/**
 * Not silent (no /S): the installer itself shows the progress. It waits for the app to end, replaces it and, with
 * --force-run, opens the new version; --updated leaves the shortcuts, the settings and the helper's service alone.
 */
export const INSTALLER_ARGS = ['--updated', '--force-run']

/** Starts the installer so that it outlives the app. Resolves once it runs – only then may the app quit. */
export async function startInstaller(setup: string): Promise<void> {
  // The working folder is never the installation: the installer replaces it.
  const child = spawn(setup, INSTALLER_ARGS, { cwd: dirname(setup), detached: true, stdio: 'ignore' })
  await new Promise<void>((resolve, reject) => {
    child.once('spawn', resolve)
    child.once('error', reject)
  })
  child.unref()
}
