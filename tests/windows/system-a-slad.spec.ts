/**
 * Tymczasowo: co budzi `cleanmgr /sagerun`, który skończył pracę i czeka (bieg 52374140247: folder znika po 3–10 s, potem
 * 0 s procesora i okno „Cleaning up drive” bez końca). Próby po kolei, od najłagodniejszej.
 */
import { expect, test } from '@playwright/test'
import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { ps, sleep } from './tools'

const OLD = 'C:\\Windows.old'
const KEY = 'HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Explorer\\VolumeCaches'
const TYPE = `Add-Type -TypeDefinition '
using System; using System.Runtime.InteropServices;
public static class W {
  public delegate bool V(IntPtr h, IntPtr p);
  [DllImport("user32.dll")] static extern bool EnumWindows(V v, IntPtr p);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll")] static extern bool PostMessage(IntPtr h, uint m, IntPtr w, IntPtr l);
  [DllImport("user32.dll")] static extern void mouse_event(uint f, int x, int y, uint d, IntPtr e);
  public static int Post(int of, uint m) { int n = 0; EnumWindows(delegate(IntPtr h, IntPtr p) { uint pid; GetWindowThreadProcessId(h, out pid); if (pid == of && PostMessage(h, m, IntPtr.Zero, IntPtr.Zero)) n++; return true; }, IntPtr.Zero); return n; }
  public static void Mouse() { mouse_event(1, 3, 3, 0, IntPtr.Zero); } }'`

test('ślad: co budzi cleanmgr', async () => {
  test.setTimeout(10 * 60_000)
  for (const folder of [true, false]) {
    rmSync(OLD, { recursive: true, force: true })
    if (folder) {
      mkdirSync(`${OLD}\\Windows\\System32`, { recursive: true })
      writeFileSync(`${OLD}\\Windows\\System32\\stary.dll`, Buffer.alloc(3 * 1024 * 1024, 1))
    }
    ps(`Set-ItemProperty -LiteralPath '${KEY}\\Previous Installations' -Name StateFlags7413 -Value 2 -Type DWord`)
    const from = Date.now()
    const tool = spawn('C:\\Windows\\System32\\cleanmgr.exe', ['/sagerun:7413'], { stdio: 'ignore' })
    let code: number | null | undefined
    let at = 0
    tool.on('exit', (c) => {
      code = c
      at = Date.now() - from
    })
    await sleep(25_000)
    const say = (what: string): void => console.log(`#### ${folder ? 'z folderem' : 'bez folderu'}, ${what}: kod ${String(code)} po ${at} ms, teraz ${Date.now() - from} ms, Windows.old ${existsSync(OLD)}`)
    say('sam')
    for (const [what, run] of [['WM_NULL', `[W]::Post(${tool.pid}, 0)`], ['WM_MOUSEMOVE', `[W]::Post(${tool.pid}, 0x200)`], ['WM_TIMER', `[W]::Post(${tool.pid}, 0x113)`], ['prawdziwa mysz', '[W]::Mouse()'], ['WM_CLOSE', `[W]::Post(${tool.pid}, 0x10)`]] as const) {
      if (code !== undefined) break
      const n = ps(`${TYPE}; ${run}`)
      await sleep(8000)
      say(`${what} (${n})`)
    }
    if (code === undefined) tool.kill()
  }
  ps(`Remove-ItemProperty -LiteralPath '${KEY}\\Previous Installations' -Name StateFlags7413 -ErrorAction SilentlyContinue`)
  rmSync(OLD, { recursive: true, force: true })
  expect(existsSync(OLD)).toBe(false)
})
