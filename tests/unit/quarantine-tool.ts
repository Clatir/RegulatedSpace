/** The pure parts of the quarantine (helper/src/Common/Quarantine*.cs) behind a small program: helper/tests/quarantine-cli. */
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

// CI always has the .NET SDK; a computer without it can still run the rest of the tests.
export const able = !!process.env.CI || spawnSync('dotnet', ['--version']).status === 0

export type Answer = Record<string, unknown> & { error?: string }

export class Tool {
  private readonly dir = mkdtempSync(join(tmpdir(), 'rs-quarantine-'))

  constructor() {
    execFileSync('dotnet', ['build', resolve('helper/tests/quarantine-cli/quarantine-cli.csproj'), '-c', 'Release', '-v', 'q', '--nologo', '-o', join(this.dir, 'bin'), `-p:BaseIntermediateOutputPath=${join(this.dir, 'obj')}/`], { stdio: 'inherit' })
  }

  ask(...questions: Record<string, unknown>[]): Answer[] {
    const out = execFileSync('dotnet', [join(this.dir, 'bin', 'quarantine-cli.dll')], { input: questions.map((q) => JSON.stringify(q)).join('\n') + '\n', encoding: 'utf8', maxBuffer: 1 << 28 })
    return out.trim().split('\n').map((l) => JSON.parse(l) as Answer)
  }

  remove(): void {
    rmSync(this.dir, { recursive: true, force: true })
  }
}
