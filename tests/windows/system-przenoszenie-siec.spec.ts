/** move.start from, to and between network disks on a real Windows. Windows CI only. */
import { test } from '@playwright/test'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { prepare, ps, PROGRAMS, ROOT, run } from './tools'

const SIEC = join(PROGRAMS, 'helper-test', 'siec.exe')

test('rozpoznanie sieci', () => {
  test.setTimeout(40 * 60_000)
  prepare()
  const csc = run('C:\\Windows\\Microsoft.NET\\Framework64\\v4.0.30319\\csc.exe', ['/nologo', '/codepage:65001', '/platform:x64', `/r:${join(PROGRAMS, 'helper-test', 'rs-agent.exe')}`, `/out:${SIEC}`, resolve('helper/tests/move-windows/Siec.cs')])
  if (csc.code !== 0) throw new Error(csc.out)
  const local = `${ROOT}\\siec`
  mkdirSync(local, { recursive: true })
  ps(`New-SmbShare -Name rs-net -Path '${local}' -FullAccess (whoami) | Out-Null; net use N: \\\\localhost\\rs-net | Out-Null
    New-Item -ItemType Junction '${local}\\łącze' -Target 'C:\\Windows' | Out-Null
    New-Item -ItemType SymbolicLink '${local}\\symlink' -Target 'C:\\Windows' | Out-Null`)
  console.log(ps(`(Get-CimInstance Win32_OperatingSystem).Caption; Get-SmbConnection | Format-List | Out-String; Get-SmbClientConfiguration | Format-List | Out-String; Get-PSDrive | Out-String`))
  console.log(run(SIEC, ['look', 'N:\\', '\\\\localhost\\rs-net', local]).out)
  for (const fs of ['fat32', 'exfat']) {
    const script = `${ROOT}\\diskpart.txt`
    const vhd = `${ROOT}\\${fs}.vhdx`
    writeFileSync(script, [`create vdisk file=${vhd} maximum=300 type=expandable`, `select vdisk file=${vhd}`, 'attach vdisk', 'create partition primary', `format fs=${fs} quick label=RS`, `assign letter=W`].join('\r\n'))
    console.log(`##### ${fs}`, run('diskpart.exe', ['/s', script]).code)
    ps(`New-SmbShare -Name rs-${fs} -Path 'W:\\' -FullAccess (whoami) | Out-Null`)
    console.log(run(SIEC, ['look', `\\\\localhost\\rs-${fs}\\`, `\\\\localhost\\rs-${fs}`, 'W:']).out)
    ps(`Remove-SmbShare rs-${fs} -Force`)
    writeFileSync(script, [`select vdisk file=${vhd}`, 'detach vdisk'].join('\r\n'))
    run('diskpart.exe', ['/s', script])
  }
})
