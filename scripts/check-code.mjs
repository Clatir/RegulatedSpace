#!/usr/bin/env node
// adapted from RD scripts/check-code.mjs @ 36452d6
/**
 * Checks of the code that types and tests do not catch:
 * - the built `out/main/start.js` requires only electron and Node, and loads `index.js` itself (`checkStart`);
 * - no two files in one folder have names that differ only in letter case (`checkCaseClash`) – Windows does not tell them apart;
 * - no file has the marks of a merge left unsolved (`checkMergeMarks`): inside a comment they even compile;
 * - the network is used only by the updates (`checkNetwork`): spec 3.10, no telemetry;
 * - the sources of the privileged helper match the sum in helper/version.json (`checkHelperVersion`, T5): a change of theirs
 *   without a new number would leave an old helper installed;
 * - the helper starts no program except those of its closed list (`checkProcessStart`) and never uses the network
 *   (`checkHelperNetwork`).
 * node scripts/check-code.mjs [--quick]    – `--quick`: without the built files (the git hook)
 * node scripts/check-code.mjs --self-test  – each check catches its case
 * node scripts/check-code.mjs --helper-sum – prints the current sum of the helper's sources
 */
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { PROGRAMS } from './helper-programs.mjs'
import { PRESENTMON } from './presentmon.mjs'

const root = fileURLToPath(new URL('..', import.meta.url))
const rel = (p) => relative(root, p).replace(/\\/g, '/')

function files(dir, ext) {
  if (!existsSync(dir)) return []
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n)
    return statSync(p).isDirectory() ? files(p, ext) : ext.some((e) => n.endsWith(e)) ? [p] : []
  })
}

export function checkStart(text) {
  const problems = []
  // Rolldown calls an imported function indirectly – `(0, node_path.join)(…)`: read it as `node_path.join(…)`.
  const plain = text.replace(/\(0,\s*([\w$]+(?:\.[\w$]+)*)\)/g, '$1')
  for (const m of plain.matchAll(/require\(([^)]*)\)/g)) {
    const arg = m[1].trim()
    const lit = /^["']([^"']+)["']$/.exec(arg)
    if (lit) {
      if (!/^(electron|node:[a-z_/]+)$/.test(lit[1])) problems.push(`start.js wymaga „${lit[1]}” – start może importować tylko electron i moduły Node`)
    } else if (!/join\(__dirname,\s*["']index\.js["']$/.test(arg)) problems.push(`start.js: nieoczekiwane require(${arg})`)
  }
  return problems
}

export function checkCaseClash(paths) {
  const seen = new Map()
  const problems = []
  for (const p of paths) {
    const key = join(dirname(p), p.split(/[\\/]/).pop().replace(/\.\w+$/, '').toLowerCase())
    const bare = p.replace(/\.\w+$/, '')
    if (seen.has(key) && seen.get(key) !== bare) problems.push(`${p}: nazwa różni się od ${seen.get(key)} tylko wielkością liter`)
    else seen.set(key, bare)
  }
  return problems
}

export function checkMergeMarks(sources) {
  return Object.entries(sources).filter(([, text]) => /^(?:<{7}|>{7}) /m.test(text)).map(([p]) => `${p}: został znacznik nierozwiązanego konfliktu`)
}

const NETWORK = /\b(?:fetch\s*\(|XMLHttpRequest|WebSocket\s*\(|https?\.(?:get|request)\s*\(|net\.request\s*\(|node:https?['"]|navigator\.sendBeacon)/
const NETWORK_ALLOWED = /^src\/main\/update\//

/** `sources`: path → code. */
export function checkNetwork(sources) {
  return Object.entries(sources)
    .filter(([path, code]) => !NETWORK_ALLOWED.test(path) && NETWORK.test(code.replace(/\/\*[\s\S]*?\*\/|(^|[^:])\/\/.*/g, '$1')))
    .map(([path]) => `${path}: połączenie sieciowe poza src/main/update – sieć służy tylko do aktualizacji`)
}

/** The folders that end in one of the helper's programs: a new one is checked as soon as it is built. */
const HELPER = new RegExp(`^helper/src/(?:${[...new Set(PROGRAMS.flatMap((p) => p.dirs))].join('|')})/`)
const cs = (sources, pattern) =>
  Object.entries(sources)
    .filter(([path, code]) => HELPER.test(path) && pattern.test(code.replace(/\/\*[\s\S]*?\*\/|(^|[^:])\/\/.*/gm, '$1')))
    .map(([path]) => path)

const START = /\bProcess\.Start\s*\(|\bnew\s+(?:[\w.]+\.)?Process(?:StartInfo)?\b(?!\s*\[)|\bCreateProcess\w*\s*\(|\bShellExecute\w*\s*\(|\bWinExec\s*\(/

/**
 * The programs the helper may start are named by constants in Common/Programs.cs. Only the agent, which has the user's own
 * rights, starts one more: the uninstaller the user has clicked, read again from Windows (UserPrograms.cs).
 */
const STARTS = ['helper/src/Common/Programs.cs', 'helper/src/Inventory/UserPrograms.cs']
export function checkProcessStart(sources) {
  return cs(sources, START)
    .filter((path) => !STARTS.includes(path))
    .map((path) => `${path}: uruchamia program poza Common/Programs.cs (zamknięta lista programów pomocnika)`)
}

/** Named pipes (System.IO.Pipes) are the helper's only talk with another program. */
const HELPER_NETWORK = /\bSystem\.Net\b|\b(?:WebClient|WebRequest|HttpWebRequest|HttpClient|HttpListener|Socket|TcpClient|TcpListener|UdpClient)\b|\b(?:winhttp|wininet|ws2_32|urlmon)\b|\b(?:WinHttp|Internet(?:Open|Connect|ReadFile)|URLDownloadTo)\w*/i

export function checkHelperNetwork(sources) {
  return cs(sources, HELPER_NETWORK).map((path) => `${path}: połączenie sieciowe w pomocniku – sieci używają tylko aktualizacje w programie`)
}

/** .NET stops at a name that goes while it reads, so the names are read in one place, which reads them again. */
const NAMES = /\.Get(?:SubKey|Value)Names\b/
const REGISTRY_NAMES = 'helper/src/Common/RegistryNames.cs'
export function checkRegistryNames(sources) {
  return cs(sources, NAMES)
    .filter((path) => path !== REGISTRY_NAMES)
    .map((path) => `${path}: nazwy z rejestru czyta tylko RegistryNames (Keys, Values), bo klucz może zniknąć w trakcie`)
}

/** The sources of what is installed with the consent of Windows, as the beginnings of their paths. */
const INSTALLED = PROGRAMS.flatMap((p) => p.installed ?? p.dirs.map((d) => `${d}/`)).map((d) => `helper/src/${d}`)

/** Everything that ends in the privileged programs, in a fixed order; line ends do not count. */
export function helperSum() {
  const h = createHash('sha256')
  for (const f of files(join(root, 'helper', 'src'), ['.cs']).map(rel).filter((p) => INSTALLED.some((d) => p.startsWith(d))).sort()) {
    h.update(`${f}\n`).update(readFileSync(join(root, f), 'utf8').replace(/\r\n/g, '\n'))
  }
  // PresentMon is installed with it: another one has to reach the computers that have the helper already.
  h.update(JSON.stringify(PRESENTMON))
  return h.digest('hex')
}

export function checkHelperVersion(saved, sum) {
  return saved?.sources === sum ? [] : [`helper/version.json: suma źródeł pomocnika jest nieaktualna. Zmieniony pomocnik dostaje wyższy numer „version”, a do „sources” wpisz ${sum}`]
}

function selfTest() {
  const cases = [
    ['start z zależnością', checkStart('require("zod")'), 1],
    ['start poprawny', checkStart('require("electron");require("node:fs");require(join(__dirname, "index.js"))'), 0],
    ['wielkość liter', checkCaseClash(['a/Scan.tsx', 'a/scan.ts']), 1],
    ['konflikt', checkMergeMarks({ 'a.cs': `// a\n${'<'.repeat(7)} HEAD\n// b\n` }), 1],
    ['bez konfliktu', checkMergeMarks({ 'a.md': 'Nagłówek\n=======\n' }), 0],
    ['bez kolizji', checkCaseClash(['a/Scan.tsx', 'b/scan.ts', 'a/Scan.ts']), 0],
    ['sieć na ekranie', checkNetwork({ 'src/renderer/a.ts': 'await fetch(url)' }), 1],
    ['sieć w aktualizacjach', checkNetwork({ 'src/main/update/a.ts': 'await fetch(url)' }), 0],
    ['sieć w komentarzu', checkNetwork({ 'src/main/a.ts': '// fetch(url)\nconst a = 1' }), 0],
    ['program w usłudze', checkProcessStart({ 'helper/src/Service/A.cs': 'Process.Start(x);' }), 1],
    ['program w parserze', checkProcessStart({ 'helper/src/Ntfs/A.cs': 'var p = new Process(); p.Start();' }), 1],
    ['program w komentarzu', checkProcessStart({ 'helper/src/Ntfs/A.cs': '// Process.Start(x);\nint a = 1; // Process.Start(x)' }), 0],
    ['odczyt procesów', checkProcessStart({ 'helper/src/Inventory/A.cs': 'Process[] a = new Process[3]; Process.GetProcesses();' }), 0],
    ['sieć w pomocniku', checkHelperNetwork({ 'helper/src/Ntfs/A.cs': 'using System.Net;', 'helper/src/Service/B.cs': 'new TcpClient()', 'helper/src/Agent/C.cs': '[DllImport("winhttp.dll")]' }), 3],
    ['potok nazwany', checkHelperNetwork({ 'helper/src/Common/A.cs': 'using System.IO.Pipes; new NamedPipeClientStream("."); // System.Net' }), 0],
    ['program z listy', checkProcessStart({ 'helper/src/Common/Programs.cs': 'Process.Start(x);' }), 0],
    ['nazwy z rejestru', checkRegistryNames({ 'helper/src/Service/A.cs': 'k.GetSubKeyNames()', 'helper/src/Admin/B.cs': 'k.GetValueNames();', 'helper/src/Common/RegistryNames.cs': 'k.GetSubKeyNames' }), 2],
    ['stara suma', checkHelperVersion({ sources: 'a' }, 'b'), 1],
    ['zgodna suma', checkHelperVersion({ sources: 'b' }, 'b'), 0]
  ]
  let bad = 0
  for (const [name, got, want] of cases) if (got.length !== want) { bad++; console.error(`samotest „${name}”: ${got.length} zamiast ${want}`) }
  console.log(bad ? 'Samotest: BŁĄD' : `Samotest: ${cases.length} przypadków`)
  return bad ? 1 : 0
}

function main(argv) {
  if (argv.includes('--self-test')) return selfTest()
  if (argv.includes('--helper-sum')) { console.log(helperSum()); return 0 }
  const problems = []
  const start = join(root, 'out', 'main', 'start.js')
  if (!argv.includes('--quick')) {
    if (existsSync(start)) problems.push(...checkStart(readFileSync(start, 'utf8')))
    else problems.push('Brak out/main/start.js – najpierw npm run build')
  }
  problems.push(...checkCaseClash(['src', 'tests', 'scripts'].flatMap((d) => files(join(root, d), ['.ts', '.tsx', '.mjs'])).map(rel)))
  const read = (list) => Object.fromEntries(list.map((p) => [rel(p), readFileSync(p, 'utf8')]))
  problems.push(...checkNetwork(read(files(join(root, 'src'), ['.ts', '.tsx']))))
  problems.push(...checkMergeMarks(read(['src', 'tests', 'scripts', 'helper', 'docs', '.github', '.claude'].flatMap((d) => files(join(root, d), ['.ts', '.tsx', '.mjs', '.cs', '.json', '.md', '.yml', '.css', '.html', '.sh'])))))
  const helper = read(files(join(root, 'helper', 'src'), ['.cs']))
  problems.push(...checkProcessStart(helper), ...checkHelperNetwork(helper), ...checkRegistryNames(helper))
  const version = join(root, 'helper', 'version.json')
  // Not in the hook: parallel branches would fight over one sum; the leading session writes it before the pull request.
  if (!argv.includes('--quick') && existsSync(version)) problems.push(...checkHelperVersion(JSON.parse(readFileSync(version, 'utf8')), helperSum()))
  for (const p of problems) console.error(`BŁĄD ${p}`)
  if (!problems.length) console.log('Kod: czysto.')
  return problems.length ? 1 : 0
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) process.exit(main(process.argv.slice(2)))
