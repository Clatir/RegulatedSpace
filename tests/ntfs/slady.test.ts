/** Traces of use that Windows and Steam leave (helper/src/Common/PrefetchFile.cs, helper/src/Inventory/VdfFile.cs) on made-up files. */
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

let dir = ''
beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), 'rs-slady-'))
  execFileSync('dotnet', ['build', resolve('helper/tests/usage-cli/usage-cli.csproj'), '-c', 'Release', '-v', 'q', '--nologo', '-o', join(dir, 'bin'), `-p:BaseIntermediateOutputPath=${join(dir, 'obj')}/`], { stdio: 'inherit' })
}, 120_000)
afterAll(() => rmSync(dir, { recursive: true, force: true }))

function read(kind: 'pf' | 'vdf', files: (Buffer | string)[]): unknown[] {
  const paths = files.map((f, i) => {
    const p = join(dir, `${i}.${kind}`)
    writeFileSync(p, f)
    return p
  })
  return execFileSync('dotnet', [join(dir, 'bin', 'usage-cli.dll'), kind, ...paths], { encoding: 'utf8' }).trim().split('\n').map((l) => JSON.parse(l) as unknown)
}

const fileTime = (ms: number): bigint => (BigInt(ms) + 11644473600000n) * 10000n
/** A file of Prefetch: the header, up to eight starts, the list of files the program opened. */
function prefetch(name: string, runs: number[], files: string[], o: { version?: number; at?: number } = {}): Buffer {
  const list = Buffer.from(files.map((f) => `${f}\0`).join(''), 'utf16le')
  const b = Buffer.alloc(0x130 + list.length)
  b.writeUInt32LE(o.version ?? 31, 0)
  b.write('SCCA', 4, 'latin1')
  b.write(name.slice(0, 29), 16, 'utf16le')
  b.writeUInt32LE(o.at ?? 0x130, 0x64)
  b.writeUInt32LE(list.length, 0x68)
  runs.forEach((t, i) => b.writeBigInt64LE(fileTime(t), 0x80 + i * 8))
  list.copy(b, 0x130)
  return b
}
const V = '\\VOLUME{01d5a1b2c3d4e5f6-9a8b7c6d}'

describe('Prefetch', () => {
  it('gives the program with its letter and the latest of its starts', () => {
    const [a, b] = read('pf', [
      prefetch('GRA.EXE', [1.7e12, 1.75e12, 1.6e12], [`${V}\\WINDOWS\\SYSTEM32\\NTDLL.DLL`, `${V}\\GRY\\GRA.EXE`]),
      prefetch('GRA.EXE', [1.7e12], [`${V}\\GRY\\GRA.EXE`], { version: 30 })
    ])
    expect(a).toEqual({ name: 'GRA.EXE', path: `${V}\\GRY\\GRA.EXE`, lastRun: 1.75e12, program: 'C:\\GRY\\GRA.EXE' })
    expect(b).toMatchObject({ lastRun: 1.7e12, program: 'C:\\GRY\\GRA.EXE' })
  })
  it('finds a name longer than the header keeps, and keeps a bare name when the disk is gone', () => {
    const long = 'BARDZODLUGANAZWAPROGRAMUDOTESTOW.EXE'
    const [a, b, c] = read('pf', [
      prefetch(long, [1.7e12], [`${V}\\X\\${long}`]),
      prefetch('GRA.EXE', [1.7e12], ['\\VOLUME{01d5a1b2c3d4e5f6-00000001}\\GRA.EXE']),
      prefetch('GRA.EXE', [1.7e12], [`${V}\\INNA.EXE`])
    ])
    expect(a).toMatchObject({ program: `C:\\X\\${long}` })
    expect(b).toMatchObject({ program: 'GRA.EXE' })
    expect(c).toMatchObject({ path: null, program: 'GRA.EXE' })
  })
  it('answers nothing for bytes that are not its own, and survives damaged ones', () => {
    const good = prefetch('GRA.EXE', [1.7e12], [`${V}\\GRA.EXE`])
    const bad = Array.from({ length: 40 }, (_, i) => good.subarray(0, i * 9))
    expect(read('pf', [Buffer.alloc(0), Buffer.from('MAM'), prefetch('GRA.EXE', [1.7e12], [], { version: 17 }), ...bad]).slice(0, 3)).toEqual([null, null, null])
    expect(read('pf', [prefetch('GRA.EXE', [1.7e12], [`${V}\\GRA.EXE`], { at: 0xfffffff0 }), prefetch('GRA.EXE', [], [])])).toEqual([
      { name: 'GRA.EXE', path: null, lastRun: 1.7e12, program: 'GRA.EXE' },
      { name: 'GRA.EXE', path: null, lastRun: -1, program: 'GRA.EXE' }
    ])
  })
})

describe('files of Steam', () => {
  it('reads groups, escapes and names with odd letters', () => {
    expect(read('vdf', ['"AppState"\n{\n\t"appid"\t\t"10"\n\t"name"\t\t"Gra \\"ą\\""\n\t"UserConfig"\n\t{\n\t\t"path"\t"D:\\\\Gry"\n\t}\n}\n'])).toEqual([{ AppState: { appid: '10', name: 'Gra "ą"', UserConfig: { path: 'D:\\Gry' } } }])
  })
  it('ends on a cut or a hostile file', () => {
    const r = read('vdf', ['"a" { "b" "c', '} } "x" "y"', '"a"{'.repeat(5000)])
    expect(r[0]).toEqual({ a: { b: 'c' } })
    expect(r[1]).toEqual({})
    expect(typeof r[2]).toBe('string')
  })
})
