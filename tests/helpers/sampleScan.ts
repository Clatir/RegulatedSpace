/**
 * A made-up disk C: for the screens: Windows, programs, games, the account „Test”, films, photos, a virtual machine, a
 * cloud folder, the Recycle Bin, the previous Windows, hard links, compressed files and the file system's accounts.
 * Every name is invented (beyond the folders every Windows has) and every size comes from a seeded generator, so two
 * runs give the same disk. `newer` is the same disk nine days later.
 */
import type { VolumeInfo } from '../../src/shared/protocol'
import { F, type ScanAccount, type ScanSkip } from '../../src/shared/scanFormat'
import { buildScan, type TestDir, type TestFile } from './rsscan'

const KB = 1024
const MB = 1024 ** 2
const GB = 1024 ** 3
const DAY = 24 * 60 * 60_000
const CLUSTER = 4096
/** Days between the two scans. */
export const BETWEEN_DAYS = 9

export interface SampleOptions {
  /** ms UTC; the newer scan ended two hours before it. */
  now: number
  newer?: boolean
  /** Some folders cannot be read and the sums differ: „skan niepełny”. */
  incomplete?: boolean
  lastAccess?: boolean
  /** A browser whose store of pages is a crowd of small files. */
  browser?: boolean
}

export interface Sample {
  bytes: Uint8Array
  /** What Windows would list for this disk at the time of the scan. */
  volume: VolumeInfo
  /** ms UTC */
  finishedAt: number
}

export function sampleScan(o: SampleOptions): Sample {
  let seed = 20260101
  /** mulberry32: small, seeded, good enough for sizes. */
  const random = (): number => {
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  const between = (lo: number, hi: number): number => lo + random() * (hi - lo)
  const clusters = (bytes: number): number => Math.ceil(bytes / CLUSTER) * CLUSTER
  const age = (days: number): number => Math.floor((o.now - days * DAY) / 1000)

  const file = (size: number, days = between(20, 700), extra: Partial<TestFile> = {}): TestFile => {
    const mtime = age(days)
    return { alloc: clusters(size), size: Math.round(size), mtime, atime: mtime + Math.floor(between(0, 15) * 86400), ...extra }
  }
  /** `count` files named by `name(k)`, each between `lo` and `hi`. */
  const many = (count: number, name: (k: number) => string, lo: number, hi: number, days: [number, number] = [20, 700], extra: Partial<TestFile> = {}): TestDir => {
    const out: TestDir = {}
    for (let k = 1; k <= count; k++) out[name(k)] = file(between(lo, hi), between(...days), extra)
    return out
  }
  const n = (k: number, width = 4): string => String(k).padStart(width, '0')

  const games = (): TestDir => ({
    'Gwiezdny Szlak': {
      Content: { ...many(14, (k) => `poziomy_${n(k, 2)}.pak`, 2.4 * GB, 4.4 * GB, [200, 210]), ...many(600, (k) => `tekstura_${n(k)}.bin`, 2 * MB, 30 * MB, [200, 210]) },
      'GwiezdnySzlak.exe': file(180 * MB, 200)
    },
    'Kamienna Wyspa': { Data: many(420, (k) => `zasob_${n(k)}.dat`, 4 * MB, 90 * MB, [380, 400]), 'KamiennaWyspa.exe': file(96 * MB, 380) },
    'Wyścig Północy': { Trasy: many(24, (k) => `trasa_${n(k, 2)}.pak`, 300 * MB, 1.3 * GB, [90, 95]), 'Wyscig.exe': file(61 * MB, 90) }
  })

  const pictures: TestDir = {
    'Aparat 2024': many(1600, (k) => `IMG_${n(k)}.jpg`, 2 * MB, 7 * MB, [400, 700]),
    'Aparat 2025': many(1900, (k) => `IMG_${n(k + 1600)}.jpg`, 2 * MB, 8 * MB, [40, 390]),
    'Negatywy zeskanowane': many(180, (k) => `klisza_${n(k, 3)}.tif`, 40 * MB, 70 * MB, [500, 520])
  }
  const videos: TestDir = {
    'Wakacje nad morzem.mp4': file(14.2 * GB, 140),
    'Ślub w ogrodzie.mov': file(11.6 * GB, 320),
    'Koncert z balkonu.mp4': file(6.3 * GB, 60),
    Nagrania: many(38, (k) => `nagranie_${n(k, 3)}.mkv`, 250 * MB, 1.4 * GB, [30, 300])
  }
  const documents: TestDir = {
    Umowy: many(60, (k) => `Umowa ${n(k, 3)}.pdf`, 90 * KB, 4 * MB),
    Faktury: many(260, (k) => `Faktura ${n(k, 3)}.pdf`, 40 * KB, 600 * KB),
    'Praca dyplomowa': { 'Rozdziały.docx': file(8 * MB, 33), 'Dane pomiarowe.xlsx': file(46 * MB, 35), ...many(40, (k) => `wykres ${n(k, 2)}.png`, 100 * KB, 2 * MB, [35, 60]) },
    'Poczta archiwum.pst': file(3.8 * GB, 12)
  }
  const downloads: TestDir = {
    'instalator edytora.exe': file(640 * MB, 210),
    'kopia zdjęć od rodziny.zip': file(4.9 * GB, 95),
    'obraz systemu testowego.iso': file(5.7 * GB, 180),
    'sterowniki.zip': file(820 * MB, 260),
    ...many(60, (k) => `załącznik ${n(k, 2)}.pdf`, 80 * KB, 8 * MB)
  }

  /** Files of the cloud drive: some lie here, some only in the cloud (no clusters, only a length). */
  const here = (size: number, days: number): TestFile => file(size, days, { flags: F.CLOUD })
  const away = (size: number, days: number): TestFile => ({ alloc: 0, size: Math.round(size), mtime: age(days), flags: F.CLOUD | F.RECALL | F.REPARSE })
  const cloud: TestDir = {
    Dokumenty: Object.fromEntries(Array.from({ length: 120 }, (_, k) => [`notatka ${n(k + 1, 3)}.docx`, k % 3 ? away(between(60 * KB, 3 * MB), between(100, 600)) : here(between(60 * KB, 3 * MB), between(2, 90))])),
    'Zdjęcia z telefonu': Object.fromEntries(Array.from({ length: 900 }, (_, k) => [`telefon_${n(k + 1)}.heic`, k < 260 ? here(between(1.5 * MB, 4 * MB), between(2, 90)) : away(between(1.5 * MB, 4 * MB), between(100, 900))])),
    'Nagrania z drona': { 'lot nad jeziorem.mp4': away(7.4 * GB, 220), 'lot nad lasem.mp4': away(5.2 * GB, 215) }
  }

  const project: TestDir = {
    '.git': many(300, (k) => `obiekt_${n(k)}`, 1 * KB, 200 * KB, [3, 200]),
    node_modules: Object.fromEntries(Array.from({ length: 90 }, (_, k) => [`paczka-${n(k + 1, 2)}`, many(22, (i) => `plik${i}.js`, 1 * KB, 90 * KB, [100, 110])])),
    src: many(70, (k) => `widok${k}.tsx`, 2 * KB, 30 * KB, [1, 90]),
    'package.json': file(2 * KB, 8)
  }

  const appData: TestDir = {
    Local: {
      Temp: many(o.newer ? 180 : 700, (k) => `tmp${n(k)}.tmp`, 40 * KB, 11 * MB, [0, 60]),
      Przeglądarka: { 'Pamięć podręczna': many(900, (k) => `f_${n(k, 6)}`, 30 * KB, 7 * MB, [0, 40]) }
    },
    Roaming: { 'Pakiet Biurowy': many(140, (k) => `ustawienia${k}.dat`, 1 * KB, 3 * MB), Komunikator: many(260, (k) => `załącznik_${n(k)}.bin`, 100 * KB, 14 * MB) }
  }

  // Of fixed sizes, so that the numbers of all that is made up after it stay as they were.
  ;(appData.Local as TestDir).Google = { Chrome: { 'User Data': { Default: { Cache: { Cache_Data: { data_1: file(1.5 * GB, 3), data_2: file(1 * GB, 9), data_3: file(0.5 * GB, 1) } }, Network: { Cookies: file(12 * MB, 1) } } } } }

  const system32: TestDir = {}
  const winsxs: TestDir = {}
  for (let k = 1; k <= 1400; k++) {
    const link = `sys${k}`
    const size = between(20 * KB, 7 * MB)
    const wof = k % 4 === 0
    const f = file(size, between(150, 600), wof ? { flags: F.WOF | F.REPARSE, link } : { link })
    if (wof) f.alloc = clusters(size * 0.52)
    system32[`skladnik${n(k)}.dll`] = f
    const component = `amd64_skladnik-${n(Math.ceil(k / 100), 2)}`
    ;(winsxs[component] ??= {}) as TestDir
    ;(winsxs[component] as TestDir)[`skladnik${n(k)}.dll`] = { ...f }
  }
  Object.assign(winsxs, { Backup: many(900, (k) => `manifest_${n(k)}.manifest`, 4 * KB, 90 * KB, [100, 500]), 'amd64_sterowniki-stare': many(60, (k) => `pakiet_${n(k, 3)}.sys`, 30 * MB, 110 * MB, [400, 600]) })

  const windows: TestDir = {
    System32: { ...system32, config: many(12, (k) => `gałąź${k}.hiv`, 30 * MB, 160 * MB, [0, 3]), LogFiles: many(90, (k) => `dziennik_${n(k, 3)}.log`, 1 * MB, 40 * MB, [1, 300], { flags: F.COMPRESSED }) },
    WinSxS: winsxs,
    Installer: many(110, (k) => `${(1000 + k).toString(16)}a.msi`, 3 * MB, 140 * MB, [60, 900]),
    SoftwareDistribution: { Download: many(40, (k) => `aktualizacja_${n(k, 2)}.cab`, 20 * MB, 120 * MB, [5, 90]) },
    Fonts: many(420, (k) => `czcionka${n(k, 3)}.ttf`, 30 * KB, 2 * MB, [500, 900]),
    Temp: many(120, (k) => `cbs_${n(k, 3)}.log`, 1 * MB, 12 * MB, [1, 120]),
    'MEMORY.DMP': file(2.1 * GB, 41)
  }
  // A compressed file is longer than what it takes on the disk.
  for (const f of Object.values((windows.System32 as TestDir).LogFiles as TestDir) as TestFile[]) f.alloc = clusters(f.size! * 0.3)

  const recycle: TestDir = {
    'stary film.mp4': file(1.6 * GB, 70),
    'kopia projektu.zip': file(900 * MB, 45),
    ...many(34, (k) => `$R${n(k, 3)}.jpg`, 1 * MB, 9 * MB, [10, 200])
  }

  const tree: TestDir = {
    '$Recycle.Bin': { 'S-1-5-21-1001': recycle },
    'Documents and Settings': {},
    PerfLogs: {},
    'Program Files': {
      'Pakiet Biurowy': { ...many(700, (k) => `modul${n(k, 3)}.dll`, 60 * KB, 9 * MB, [120, 130]), 'edytor.exe': file(48 * MB, 120) },
      'Edytor Grafiki': { wtyczki: many(240, (k) => `wtyczka${n(k, 3)}.dll`, 1 * MB, 22 * MB, [210, 220]), 'grafika.exe': file(310 * MB, 210) },
      'Narzędzia programisty': many(800, (k) => `narzedzie${n(k, 3)}.exe`, 80 * KB, 14 * MB, [100, 140]),
      WindowsApps: many(300, (k) => `aplikacja${n(k, 3)}.dll`, 200 * KB, 12 * MB, [20, 300])
    },
    'Program Files (x86)': { Przeglądarka: many(130, (k) => `lib${n(k, 3)}.dll`, 200 * KB, 14 * MB, [6, 8]), 'Stary Odtwarzacz': many(50, (k) => `kodek${k}.dll`, 100 * KB, 5 * MB, [1500, 1600]) },
    ProgramData: {
      'Package Cache': many(60, (k) => `instalator_${n(k, 2)}.msi`, 8 * MB, 190 * MB, [100, 600]),
      'Pakiet Biurowy': many(90, (k) => `dane${k}.bin`, 1 * MB, 20 * MB)
    },
    'System Volume Information': many(5, (k) => `{punkt-przywracania-${k}}`, 1.2 * GB, 2.6 * GB, [3, 60]),
    Users: {
      Public: { Pictures: many(20, (k) => `przyklad${k}.jpg`, 500 * KB, 3 * MB) },
      Test: {
        AppData: appData,
        Desktop: { 'skróty i notatki.txt': file(3 * KB, 2), 'zrzut ekranu.png': file(1.4 * MB, 5) },
        Documents: documents,
        Downloads: downloads,
        Music: { 'Nagrane płyty': many(420, (k) => `utwor_${n(k, 3)}.flac`, 18 * MB, 45 * MB, [600, 900]), Składanki: many(300, (k) => `piosenka_${n(k, 3)}.mp3`, 3 * MB, 11 * MB) },
        OneDrive: cloud,
        Pictures: pictures,
        Projekty: { sklep: project },
        Videos: videos,
        'Maszyny wirtualne': { 'Linux testowy': { 'dysk.vhdx': file(o.newer ? 46 * GB : 41.5 * GB, 1, { flags: F.SPARSE }), 'pamiec.vmem': file(4 * GB, 400), 'ustawienia.vmcx': file(60 * KB, 1) } }
      }
    },
    Windows: windows,
    'Windows.old': {
      Windows: { System32: many(500, (k) => `stary${n(k)}.dll`, 100 * KB, 9 * MB, [210, 800]), WinSxS: many(400, (k) => `starszy${n(k)}.dll`, 100 * KB, 12 * MB, [210, 800]) },
      'Program Files': many(90, (k) => `program${k}.bin`, 20 * MB, 120 * MB, [210, 800])
    },
    XboxGames: games(),
    'pagefile.sys': file(o.newer ? 12 * GB : 9.5 * GB, 0, { flags: F.SYSTEM | F.HIDDEN }),
    'hiberfil.sys': file(6.4 * GB, 0, { flags: F.SYSTEM | F.HIDDEN }),
    'swapfile.sys': file(16 * MB, 0, { flags: F.SYSTEM | F.HIDDEN }),
    'DumpStack.log.tmp': file(8 * KB, 1, { flags: F.SYSTEM | F.HIDDEN })
  }

  if (o.newer) {
    const test = (tree.Users as TestDir).Test as TestDir
    ;(tree.XboxGames as TestDir)['Latarnia na krańcu'] = { Dane: many(30, (k) => `rozdzial_${n(k, 2)}.pak`, 800 * MB, 1.8 * GB, [6, 6]), 'Latarnia.exe': file(120 * MB, 6) }
    const films = test.Videos as TestDir
    delete films['Koncert z balkonu.mp4']
    films['Urodziny 2026.mp4'] = file(9.4 * GB, 4)
    ;(test.Pictures as TestDir)['Aparat 2026'] = many(520, (k) => `IMG_${n(k + 3500)}.jpg`, 3 * MB, 9 * MB, [0, 8])
    delete (test.Downloads as TestDir)['obraz systemu testowego.iso']
    ;((tree['$Recycle.Bin'] as TestDir)['S-1-5-21-1001'] as TestDir)['nagranie ekranu.mkv'] = file(3.9 * GB, 3)
  }

  // Stores of small files named by a program, with sizes of their own: the generator above keeps its order.
  const hashed = (count: number, from: number): TestDir =>
    Object.fromEntries(Array.from({ length: count }, (_, k) => [((from + k) * 2654435761).toString(16).padStart(16, '0'), { alloc: 2 * CLUSTER, size: 5200 + (k % 7) * 300, mtime: age(3 + (k % 40)) } satisfies TestFile]))
  appData.Local = { ...(appData.Local as TestDir), 'Edytor Grafiki': { 'Pamięć miniatur': Object.fromEntries(Array.from({ length: 16 }, (_, k) => [k.toString(16), hashed(150, 1 + k * 150)])) } }
  appData.Roaming = { ...(appData.Roaming as TestDir), '3f9ac1': hashed(1300, 5000) }
  if (o.browser) appData.Local = { ...(appData.Local as TestDir), Microsoft: { ...((appData.Local as TestDir).Microsoft as TestDir), Edge: { 'User Data': { Default: { Cache: { Cache_Data: hashed(1200, 9000) } } } } } }

  const dirFlags: Record<string, number> = {
    'Documents and Settings': F.REPARSE | F.SURROGATE | F.HIDDEN | F.SYSTEM,
    'Users\\Test\\OneDrive': F.CLOUD | F.REPARSE,
    'Users\\Test\\OneDrive\\Dokumenty': F.CLOUD | F.REPARSE,
    'Users\\Test\\OneDrive\\Zdjęcia z telefonu': F.CLOUD | F.REPARSE,
    'Users\\Test\\OneDrive\\Nagrania z drona': F.CLOUD | F.REPARSE,
    ...(o.incomplete ? { 'Program Files\\WindowsApps': F.DENIED } : {})
  }
  if (o.incomplete) (tree['Program Files'] as TestDir).WindowsApps = {}

  const account = (id: ScanAccount['id'], bytes: number, count = 1): ScanAccount => ({ id, bytes: clusters(bytes), count })
  const accounts = [
    account('mft', 1.18 * GB),
    account('logfile', 64 * MB),
    account('bitmap', 15 * MB),
    account('badclusters', 0, 0),
    account('indexes', 312 * MB, 4200),
    account('usn', 34 * MB),
    account('txf', 3 * MB),
    account('deleted', o.newer ? 0 : 210 * MB, o.newer ? 0 : 3),
    account('metadata', 46 * MB),
    account('reserved', 7.1 * GB)
  ]
  const skipped: ScanSkip[] = o.incomplete
    ? [
        { path: 'C:\\Program Files\\WindowsApps', reason: 'denied', detail: '' },
        { path: 'C:\\Users\\Test\\AppData\\Local\\Temp\\tmp0007.tmp', reason: 'changed', detail: '' }
      ]
    : []

  const used = allocOf(tree) + accounts.reduce((sum, a) => sum + a.bytes, 0) + (o.incomplete ? 2.4 * GB : clusters(o.newer ? 38 * MB : 61 * MB))
  const total = clusters(476.3 * GB)
  const finishedAt = o.now - 2 * 60 * 60_000 - (o.newer ? 0 : BETWEEN_DAYS * DAY)
  const volume: VolumeInfo = {
    letter: 'C',
    path: 'C:\\',
    label: 'System',
    fs: 'NTFS',
    serial: 'TEST-C',
    clusterBytes: CLUSTER,
    totalBytes: total,
    kind: 'internal',
    system: true,
    usedBytes: used,
    freeBytes: total - used,
    method: 'mft',
    drives: [0]
  }
  const bytes = buildScan({
    tree,
    dirFlags,
    dirTimes: true,
    header: {
      startedAt: finishedAt - 74_000,
      finishedAt,
      accounts,
      skipped,
      lastAccessOn: o.lastAccess ?? false,
      volume: { label: 'System', serial: 'TEST-C', totalBytes: total },
      windows: { usedBefore: used - (o.newer ? 0 : clusters(12 * MB)), usedAfter: used, freeAfter: total - used }
    }
  })
  return { bytes, volume, finishedAt }
}

/** What the files of the tree take; a file with more than one name once. */
function allocOf(tree: TestDir, seen = new Set<string>()): number {
  let sum = 0
  for (const v of Object.values(tree)) {
    if (typeof v === 'number') sum += v
    else if (typeof (v as TestFile).size === 'number' || typeof (v as TestFile).alloc === 'number') {
      const f = v as TestFile
      if (f.link !== undefined) {
        if (seen.has(f.link)) continue
        seen.add(f.link)
      }
      sum += f.alloc ?? 0
    } else sum += allocOf(v as TestDir, seen)
  }
  return sum
}

/** The other disks of the made-up computer: a second internal one without a scan and a network folder. */
export function otherVolumes(): VolumeInfo[] {
  const disk = (letter: string, label: string, total: number, used: number, extra: Partial<VolumeInfo> = {}): VolumeInfo => ({
    letter,
    path: `${letter}:\\`,
    label,
    fs: 'NTFS',
    serial: `TEST-${letter}`,
    clusterBytes: CLUSTER,
    totalBytes: total,
    kind: 'internal',
    system: false,
    usedBytes: used,
    freeBytes: total - used,
    method: 'mft',
    drives: [1],
    ...extra
  })
  return [disk('D', 'Dane', 931.5 * GB, 604 * GB), disk('N', 'Archiwum domowe', 3725 * GB, 2210 * GB, { kind: 'network', method: 'walk', serial: '', drives: [] })]
}
