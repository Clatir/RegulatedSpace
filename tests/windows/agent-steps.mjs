// Runs rs-agent.exe through a list of steps and writes down every line it said. A program of its own, because the tests
// start it on other accounts of Windows (tests/windows/tools.ts).
//   node agent-steps.mjs <rs-agent.exe> <steps.json> <result.json>
// A step: { "send": {…}, "wait": "scan.done" }; „$scanId” in it is the last scan's number.
import { spawn } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { createInterface } from 'node:readline'

const [exe, stepsFile, resultFile] = process.argv.slice(2)
const steps = JSON.parse(readFileSync(stepsFile, 'utf8'))
const lines = []
let scanId = ''
let wake = () => undefined
const child = spawn(exe, [], { stdio: ['pipe', 'pipe', 'inherit'] })
child.on('error', (e) => finish(String(e)))
child.on('exit', () => wake())
createInterface({ input: child.stdout }).on('line', (l) => {
  const m = JSON.parse(l)
  if (m.type === 'alive') return
  lines.push(m)
  if (m.scanId) scanId = m.scanId
  wake()
})
function finish(error) {
  writeFileSync(resultFile, JSON.stringify({ lines, error }))
  process.exit(error ? 1 : 0)
}
setTimeout(() => finish('za długo'), 150_000).unref()
const until = async (what) => {
  while (!lines.some(what)) await new Promise((r) => (wake = r))
}
let id = 0
for (const s of steps) {
  const now = ++id
  child.stdin.write(`${JSON.stringify({ ...s.send, id: now }).replaceAll('$scanId', scanId)}\n`)
  await until((m) => m.re === now)
  if (s.wait) await until((m) => m.type === s.wait)
}
child.stdin.end()
finish(null)
