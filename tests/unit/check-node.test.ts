/** The oldest Node.js this project runs on: the gate, package.json and CI say the same one, and the gate asks for what the code needs. */
import { execFileSync, spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const engines = (JSON.parse(readFileSync('package.json', 'utf8')) as { engines: { node: string } }).engines.node
const ci = readFileSync('.github/workflows/ci.yml', 'utf8')
const gate = (pretend: string): string => {
  // Loaded before the script, so the script sees another Node.js.
  const r = spawnSync(process.execPath, ['--import', `data:text/javascript,${encodeURIComponent(pretend)}`, 'scripts/check-node.mjs'], { encoding: 'utf8' })
  return r.status === 0 ? 'wpuszcza' : r.stderr
}

describe('the oldest Node.js', () => {
  it('is the same in package.json, in CI and in the message of the gate', () => {
    const oldest = /^>=(\d+\.\d+)$/.exec(engines)![1]!
    expect(/node: \['([\d.]+)', '\d+'\]/.exec(ci)![1]).toBe(`${oldest}.0`)
    expect(gate('import z from "node:zlib"; delete z.zstdCompress')).toContain(`wymagany ${oldest} lub nowszy`)
  })

  it('has the compression the history of scans is kept in, whatever its number says', () => {
    expect(gate('')).toBe('wpuszcza')
    expect(gate('import z from "node:zlib"; delete z.zstdCompress')).toContain('jest za stary')
    expect(gate('Object.defineProperty(process.features, "require_module", { value: false })')).toContain('jest za stary')
  })

  it('reads the gate also when it is far too old: no newer syntax in it', () => {
    expect(readFileSync('scripts/check-node.mjs', 'utf8')).not.toMatch(/\?\.|\?\?|from 'node:|\bawait\b/)
    expect(execFileSync(process.execPath, ['scripts/check-node.mjs'], { encoding: 'utf8' })).toBe('')
  })
})
