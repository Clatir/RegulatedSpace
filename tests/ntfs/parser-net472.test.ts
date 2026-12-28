/** The same sources go to csc.exe of .NET Framework on Windows: C# 5, two system libraries, nothing of Windows itself. */
import { spawnSync } from 'node:child_process'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, it } from 'vitest'

const helper = fileURLToPath(new URL('../../helper', import.meta.url))

it('silnik kompiluje się jako C# 5 dla .NET Framework 4.7.2', () => {
  const run = spawnSync('dotnet', ['build', join(helper, 'tests/ntfs-net472/ntfs-net472.csproj'), '-c', 'Release', '-v', 'quiet', '--no-incremental'], {
    encoding: 'utf8', env: { ...process.env, DOTNET_NOLOGO: '1', DOTNET_CLI_TELEMETRY_OPTOUT: '1', DOTNET_CLI_UI_LANGUAGE: 'en' }
  })
  expect(run.stdout + run.stderr).toContain('0 Error(s)')
  expect(run.status).toBe(0)
})

it('silnik nie woła Windowsa ani kodu bez kontroli pamięci', () => {
  const folder = join(helper, 'src/Ntfs')
  const files = readdirSync(folder)
  expect(files.length).toBeGreaterThan(5)
  for (const file of files) expect(readFileSync(join(folder, file), 'utf8'), file).not.toMatch(/\bunsafe\b|DllImport|InteropServices|\bfixed\s*\(|Microsoft\.Win32|System\.Diagnostics/)
})
