/** Reading files for the search of duplicates (files.digest): the right content, and not a trace left on the files. Windows CI only. */
import { spawn } from 'node:child_process'
import { createHash, randomBytes } from 'node:crypto'
import { expect, test } from '@playwright/test'
import { copyFileSync, cpSync, linkSync, mkdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { Agent, PROGRAMS, ps, ROOT, run, sleep, type Line } from './tools'

const DIR = `${ROOT}\\duplikaty`
const CLOUD = `${ROOT}\\chmura`
const MB = 1024 * 1024
const sha = (b: Buffer): string => createHash('sha256').update(b).digest('hex')
let agent: Agent
let access = ''

test.beforeAll(() => {
  rmSync(ROOT, { recursive: true, force: true })
  for (const d of [DIR, PROGRAMS]) mkdirSync(d, { recursive: true })
  for (const build of ['helper', 'helper-test']) cpSync(resolve('build', build), join(PROGRAMS, build), { recursive: true })
  access = /= (\d)/.exec(run('fsutil.exe', ['behavior', 'query', 'disablelastaccess']).out)![1]!
  // Windows writes down every opening: only so can the test see one.
  expect(run('fsutil.exe', ['behavior', 'set', 'disablelastaccess', '0']).code).toBe(0)
  agent = Agent.open('helper')
})
test.afterAll(async () => {
  await agent?.close()
  run('fsutil.exe', ['behavior', 'set', 'disablelastaccess', access])
})

interface Digest {
  path: string
  size?: number
  digest?: string
  mark?: string
  code?: string
  error?: string
}
const digest = async (whole: boolean, ...paths: string[]): Promise<Digest[]> => {
  const r = await agent.ask('files.digest', { runId: 'test', paths, whole })
  expect(r, JSON.stringify(r)).toMatchObject({ ok: true })
  return r.items as Digest[]
}
const file = (name: string, content: Buffer): string => {
  writeFileSync(`${DIR}\\${name}`, content)
  return `${DIR}\\${name}`
}
const accessed = (path: string): string => ps(`(Get-Item -LiteralPath '${path}').LastAccessTimeUtc.Ticks`)
const longAgo = (path: string): void => void ps(`(Get-Item -LiteralPath '${path}').LastAccessTimeUtc = [DateTime]'2020-01-02'`)

test('the digest is of the content; the ends alone do not see the middle', async () => {
  const one = randomBytes(3 * MB)
  const middle = Buffer.from(one)
  middle[MB] = middle[MB]! ^ 1
  const paths = [file('jeden.bin', one), file('zażółć (1).bin', one), file('środek.bin', middle), file('mały.bin', one.subarray(0, 1000)), file('pusty.bin', Buffer.alloc(0))]
  const whole = await digest(true, ...paths)
  expect(whole).toEqual([one, one, middle, one.subarray(0, 1000), Buffer.alloc(0)].map((b, k) => ({ path: paths[k], size: b.length, digest: sha(b), mark: expect.stringMatching(/^\d+ \d+ \d+ \d+$/) })))
  const ends = await digest(false, ...paths)
  expect(ends[0]!.digest).toBe(sha(Buffer.concat([one.subarray(0, 65536), one.subarray(-65536)])))
  expect(ends[2]!.digest).toBe(ends[0]!.digest)
  expect(ends[3]!.digest).toBe(whole[3]!.digest)
})

test('the digest says which file it is: the same through a share of this computer and through shares that overlap, another one for a copy', async () => {
  const inner = `${DIR}\\zdjęcia 2019`
  mkdirSync(inner)
  const content = randomBytes(MB)
  const original = file('zdjęcia 2019\\plaża.jpg', content)
  const copy = `${DIR}\\zdjęcia 2019\\kopia.jpg`
  // Two files made within one tick of Windows' clock have the same dates, and then the program says it does not know (T571).
  await sleep(100)
  copyFileSync(original, copy)
  linkSync(original, `${DIR}\\druga nazwa.jpg`)
  const computer = process.env.COMPUTERNAME!
  const shares: [string, string][] = [['rs-dupl', DIR], ['rs-dupl-w', inner]]
  const letters: [string, string][] = [['T', '\\\\localhost\\rs-dupl'], ['U', '\\\\127.0.0.1\\rs-dupl-w'], ['V', `\\\\${computer}\\rs-dupl\\zdjęcia 2019`]]
  // One script for each step: starting PowerShell takes far longer than what it does here.
  const drop = (): void => void ps([...letters.map(([l]) => `if (Test-Path ${l}:) { net use ${l}: /delete /y | Out-Null }`), ...shares.map(([name]) => `Get-SmbShare ${name} -ErrorAction SilentlyContinue | Remove-SmbShare -Force`), 'exit 0'].join('\n'))
  const timed = async <T>(what: string, work: () => Promise<T>): Promise<T> => {
    const from = Date.now()
    const r = await work()
    console.log(`${what}: ${Date.now() - from} ms`)
    return r
  }
  drop()
  try {
    ps([
      "$all = (New-Object Security.Principal.SecurityIdentifier 'S-1-1-0').Translate([Security.Principal.NTAccount]).Value",
      ...shares.map(([name, path]) => `New-SmbShare -Name ${name} -Path '${path}' -FullAccess $all | Out-Null`),
      ...letters.map(([l, address]) => `net use ${l}: '${address}' /persistent:no | Out-Null; if ($LASTEXITCODE) { throw 'net use' }`)
    ].join('\n'))
    const disks = await timed('volumes', () => agent.ask('volumes'))
    const rows = (disks.volumes as { letter: string; share?: string; own?: boolean }[]).filter((v) => letters.some(([l]) => l === v.letter)).map((v) => [v.letter, v.share, v.own])
    expect(rows).toEqual(letters.map(([l, address]) => [l, address, true]))
    expect((disks.volumes as { letter: string; share?: string }[]).find((v) => v.letter === 'C')).not.toHaveProperty('share')

    const ways = [original, `${DIR}\\druga nazwa.jpg`, 'T:\\zdjęcia 2019\\plaża.jpg', 'T:\\druga nazwa.jpg', 'U:\\plaża.jpg', 'V:\\plaża.jpg']
    const copies = [copy, 'T:\\zdjęcia 2019\\kopia.jpg', 'U:\\kopia.jpg', 'V:\\kopia.jpg']
    const read = async (whole: boolean): Promise<Digest[]> => {
      const r = await timed(whole ? 'całość' : 'końcówki', () => digest(whole, ...ways, ...copies))
      const read = whole ? content : Buffer.concat([content.subarray(0, 65536), content.subarray(-65536)])
      expect(r.map((d) => [d.path, d.digest]), JSON.stringify(r)).toEqual([...ways, ...copies].map((path) => [path, sha(read)]))
      return r
    }
    const one = await read(true)
    const marks = one.map((d) => d.mark)
    console.log(`znaki: ${JSON.stringify(marks)}`)
    expect(marks[0]).toBeTruthy()
    expect(new Set(marks.slice(0, ways.length)).size).toBe(1)
    expect(new Set(marks.slice(ways.length)).size).toBe(1)
    expect(marks[ways.length]).not.toBe(marks[0])
    // Reading leaves it alone, also when it goes through the server.
    await sleep(1500)
    expect((await read(false)).map((d) => d.mark)).toEqual(marks)
  } finally {
    drop()
  }
})

test('a compressed file has the content of the ordinary one', async () => {
  const text = Buffer.from('to samo zdanie wiele razy '.repeat(80_000))
  const [plain, ntfs, wof] = [file('zwykly.txt', text), file('ntfs.txt', text), file('wof.txt', text)]
  run('compact.exe', ['/c', ntfs])
  run('compact.exe', ['/c', '/exe:xpress4k', wof])
  expect((await digest(true, plain, ntfs, wof)).map((d) => d.digest)).toEqual([sha(text), sha(text), sha(text)])
})

test('the date of the last opening stays', async () => {
  const path = file('otwarcie.bin', randomBytes(2 * MB))
  longAgo(path)
  const before = accessed(path)
  await digest(false, path)
  await digest(true, path)
  await sleep(1500)
  expect(accessed(path)).toBe(before)
  // The same reading by another program does leave a trace here: the test can see one.
  ps(`[IO.File]::ReadAllBytes('${path}') | Out-Null`)
  await sleep(1500)
  expect(accessed(path)).not.toBe(before)
})

test('with fewer processors than threads that count, whoever works on the computer goes first', async () => {
  const long = Array.from({ length: 8 }, (_, i) => file(`liczenie${i}.bin`, randomBytes(32 * MB)))
  const short = Array.from({ length: 200 }, (_, i) => file(`krótkie${i}.bin`, randomBytes(128 * 1024)))
  // Long files are read one at a time where Windows does not say that the disk has no arm, and the machines of CI differ in that.
  const disk = run('fsutil.exe', ['fsinfo', 'sectorinfo', DIR.slice(0, 2)]).out
  const other = Agent.open('helper-test')
  /** What the priorities of the agent's threads were while it counted, against the usual one of its process: 0 = the same, -1 = one below. */
  const seen = async (paths: string[], processors: number): Promise<number[]> => {
    await other.ask('helper.status')
    const look = spawn('powershell.exe', ['-NoProfile', '-Command', `$p = Get-Process -Id ${other.child.pid}; $seen = @{}; $end = [DateTime]::Now.AddSeconds(5); while ([DateTime]::Now -lt $end) { $p.Refresh(); foreach ($t in $p.Threads) { try { $seen[$t.BasePriority] = 1 } catch {} } }; ($seen.Keys | ForEach-Object { $_ - $p.BasePriority } | Sort-Object) -join ' '`], { stdio: ['ignore', 'pipe', 'inherit'] })
    let said = ''
    look.stdout.on('data', (b: Buffer) => (said += b.toString()))
    const over = new Promise((done) => look.on('close', done))
    while (look.exitCode === null) {
      const r = await other.ask('files.digest', { runId: 'test', paths, whole: paths === long, processors })
      expect(r, JSON.stringify(r)).toMatchObject({ ok: true })
    }
    await over
    return said.trim().split(/\s+/).map(Number)
  }
  try {
    const [few, alone, enough] = [await seen(short, 2), await seen(long, 2), await seen(short, 4)]
    console.log(`liczenie, ważność wątków: 2 procesory ${few.join(' ')}, długie pliki ${alone.join(' ')}, 4 procesory ${enough.join(' ')}; dysk: ${disk.trim().split(/\r?\n/).slice(-3).join(', ')}`)
    expect(few).toContain(-1)
    expect(alone.includes(-1), disk).toBe(disk.includes('No Seek Penalty'))
    expect(enough).toContain(0)
    expect(enough).not.toContain(-1)
  } finally {
    await other.close()
  }
})

test('a file only in the cloud is not fetched', async () => {
  const cloud = (...args: string[]): void => {
    const r = run('pwsh.exe', ['-NoProfile', '-NonInteractive', '-File', resolve('tests/windows/chmura.ps1'), ...args, '-Folder', CLOUD], {}, 900_000)
    if (r.code !== 0) throw new Error(r.out)
  }
  cloud('-Zbuduj')
  try {
    const path = `${CLOUD}\\tylko w chmurze.bin`
    const attributes = (): string => ps(`[int][IO.File]::GetAttributes('${path}')`)
    const before = attributes()
    const [r] = await digest(true, path)
    console.log(`chmura: ${JSON.stringify(r)}`)
    expect(r!.digest).toBeUndefined()
    expect(r!.code).toBe('odmowa')
    expect(attributes()).toBe(before)
  } finally {
    cloud('-Sprzatnij')
  }
})

test('a program Windows has given an extended attribute is read as any other', async () => {
  const content = randomBytes(MB)
  const path = file('uruchomiony.exe', content)
  const r = run('pwsh.exe', ['-NoProfile', '-NonInteractive', '-File', resolve('tests/windows/atrybut-rozszerzony.ps1'), '-Sciezka', path])
  if (r.code !== 0) throw new Error(r.out)
  expect((await digest(true, path))[0]).toMatchObject({ path, size: MB, digest: sha(content) })
})

test('what cannot be read says why, and the rest is read', async () => {
  const good = file('dobry.bin', randomBytes(MB))
  const busy = file('zajety.bin', randomBytes(MB))
  mkdirSync(`${DIR}\\folder`)
  symlinkSync(`${DIR}\\folder`, `${DIR}\\przejscie`, 'junction')
  file('folder\\w srodku.bin', randomBytes(MB))
  const hold = ps(`$p = Start-Process powershell.exe -WindowStyle Hidden -PassThru -ArgumentList '-NoProfile','-Command',"\`$f = [IO.File]::Open('${busy}','Open','ReadWrite','None'); Start-Sleep 60"; Start-Sleep 5; $p.Id`)
  try {
    const r = await digest(true, `${DIR}\\nie ma.bin`, busy, `${DIR}\\folder`, `${DIR}\\przejscie\\w srodku.bin`, 'duplikaty\\dobry.bin', good)
    expect(r.map((d) => d.code)).toEqual(['brak', 'zajete', 'odmowa', 'odmowa', 'argument', undefined])
    expect(r[5]!.digest).toMatch(/^[0-9a-f]{64}$/)
  } finally {
    ps(`Stop-Process -Id ${hold} -Force`)
  }
})

test('many files read at once: every answer stands in the place of its file, and „Przerwij” ends all of them', async () => {
  // The large ones are read in pieces of 4 MB, two in turn.
  const large = [3 * MB, 4 * MB, 4 * MB + 1, 8 * MB - 1, 8 * MB, 9 * MB + 5, 12 * MB, 20 * MB + 3, 0]
  const contents = Array.from({ length: 60 }, (_, k) => randomBytes(k % 7 === 0 ? large[k / 7]! : 1 + k * 1000))
  const paths = contents.map((b, k) => file(`wiele ${k}.bin`, b))
  const asked = paths.flatMap((p, k) => (k % 10 === 4 ? [`${DIR}\\nie ma ${k}.bin`, p] : [p]))
  for (const whole of [true, false]) {
    const ends = (b: Buffer): Buffer => (whole || b.length <= 131072 ? b : Buffer.concat([b.subarray(0, 65536), b.subarray(-65536)]))
    const r = await digest(whole, ...asked)
    expect(r.map((d) => [d.path, d.digest ?? d.code])).toEqual(asked.map((p) => [p, paths.includes(p) ? sha(ends(contents[paths.indexOf(p)]!)) : 'brak']))
  }
  const again = Array.from({ length: 200 }, (_, k) => paths[(k % 9) * 7]!)
  const answer = agent.ask('files.digest', { runId: 'wiele', paths: again, whole: true })
  await agent.until((l: Line) => l.type === 'digest.progress' && l.runId === 'wiele' && Number(l.bytes) > 0, 60_000)
  await agent.ask('files.digest.stop', { runId: 'wiele' })
  expect(await answer).toMatchObject({ ok: false, code: 'brak' })
})

test('„Przerwij” ends the reading of a long file; the progress is told', async () => {
  const path = `${DIR}\\długi.bin`
  ps(`$b = New-Object byte[] (64MB); (New-Object Random 1).NextBytes($b); $s = [IO.File]::Create('${path}'); for ($i = 0; $i -lt 48; $i++) { $s.Write($b, 0, $b.Length) }; $s.Close()`)
  const answer = agent.ask('files.digest', { runId: 'długie', paths: [path], whole: true })
  await agent.until((l: Line) => l.type === 'digest.progress' && l.runId === 'długie' && Number(l.bytes) > 0, 60_000)
  const from = Date.now()
  await agent.ask('files.digest.stop', { runId: 'długie' })
  expect(await answer).toMatchObject({ ok: false, code: 'brak' })
  expect(Date.now() - from).toBeLessThan(5000)
  rmSync(path)
})
