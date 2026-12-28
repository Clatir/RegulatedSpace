/**
 * Runs the tests of one area of real Windows (obszary-windows.yml): node scripts/windows-tests.mjs <path of the files>
 * RS_PART=1/2 – one part of the area. RS_SHORT=true – the last commit may name the tests to run („Testy-Windows: <words>”
 * as the last lines of its message). Without such a line: everything. `--needed` runs nothing: it writes `jest=false` when
 * this machine has no such test. Built in modules only: it is called before npm ci.
 */
import { execFileSync, spawnSync } from 'node:child_process'
import { readdirSync, readFileSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'
import { pathToFileURL } from 'node:url'

const TRAILER = /^Testy-Windows:[ \t]*(\S.*?)[ \t]*$/gm

/** The words of the message's lines, as a pattern of Playwright that takes them literally; null = everything. */
export function wanted(message) {
  const words = [...message.matchAll(TRAILER)].map((m) => m[1].replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
  return words.length ? words.join('|') : null
}

export function options(path, { part, grep }) {
  // A part is cut inside a file, and only tests that may stand alone can be; the order and one worker stay as they were.
  return ['test', '-c', 'playwright.windows.config.ts', path, ...(grep ? ['--grep', grep] : part ? ['--fully-parallel', `--shard=${part}`] : [])]
}

/** Does this machine have anything to run? The first part takes all the named tests: a handful is not worth two machines. */
export const needed = (sources, { grep, part }) => !grep || ((!part || part.startsWith('1/')) && sources.some((s) => new RegExp(grep).test(s)))

function main() {
  const path = process.argv[2]
  const grep = process.env.RS_SHORT === 'true' ? wanted(execFileSync('git', ['log', '-1', '--format=%B'], { encoding: 'utf8' })) : null
  const part = process.env.RS_PART || ''
  if (process.argv[3] === '--needed') {
    const files = readdirSync(dirname(path)).filter((f) => f.startsWith(basename(path)) && f.endsWith('.spec.ts'))
    if (!needed(files.map((f) => readFileSync(join(dirname(path), f), 'utf8')), { grep, part })) {
      console.error('::notice title=Pominięte::Bieg skrócony: tu nie ma testów z opisu commita. Nic nie zostało sprawdzone.')
      console.log('jest=false')
    }
    return 0
  }
  if (grep) console.log(`::warning title=Bieg skrócony::Tylko testy pasujące do „${grep}”. To nie jest dowód na resztę.`)
  return spawnSync(process.execPath, ['node_modules/@playwright/test/cli.js', ...options(path, { part, grep })], { stdio: 'inherit' }).status ?? 1
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) process.exitCode = main()
