/**
 * Runs the tests of one area of real Windows (obszary-windows.yml): node scripts/windows-tests.mjs <path of the files>
 * RS_PART=1/2 – one part of the area. RS_SHORT=true – the last commit may name the tests to run („Testy-Windows: <words>”
 * as the last lines of its message); an area without them ends at once and says so. Without such a line: everything.
 */
import { execFileSync, spawnSync } from 'node:child_process'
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

function main() {
  const path = process.argv[2]
  const grep = process.env.RS_SHORT === 'true' ? wanted(execFileSync('git', ['log', '-1', '--format=%B'], { encoding: 'utf8' })) : null
  const part = process.env.RS_PART || ''
  const run = (args, stdio) => spawnSync(process.execPath, ['node_modules/@playwright/test/cli.js', ...args], { stdio, encoding: 'utf8' })
  if (grep) {
    console.log(`::warning title=Bieg skrócony::Tylko testy pasujące do „${grep}”. To nie jest dowód na resztę.`)
    const list = run([...options(path, { grep }), '--list', '--reporter=list'], 'pipe')
    // The first part takes all of them: a handful is not worth two machines.
    if (/^Total: 0 tests/m.test(list.stdout) || /No tests found/.test(list.stdout + list.stderr) || (part && !part.startsWith('1/'))) {
      console.log('::notice title=Pominięte::W tym obszarze nie ma testów z opisu commita. Nic nie zostało sprawdzone.')
      return 0
    }
  }
  return run(options(path, { part, grep }), 'inherit').status ?? 1
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) process.exitCode = main()
