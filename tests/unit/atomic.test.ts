import { chmodSync, mkdtempSync, promises as fs, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { writeFileAtomic } from '../../src/main/atomic'

let dir: string
beforeEach(() => (dir = mkdtempSync(join(tmpdir(), 'rs-atomic-'))))
afterEach(() => {
  vi.restoreAllMocks()
  rmSync(dir, { recursive: true, force: true })
})

describe('zapis pliku programu', () => {
  it('plik tylko do odczytu jest nazwany, a stara treść i folder zostają bez zmian', async () => {
    const file = join(dir, 'ustawienia.json')
    writeFileSync(file, 'stare')
    chmodSync(file, 0o444)
    // Linux lets the owner of the folder replace such a file; Windows does not.
    vi.spyOn(fs, 'rename').mockRejectedValue(Object.assign(new Error('EPERM'), { code: 'EPERM' }))
    await expect(writeFileAtomic(file, 'nowe')).rejects.toThrow('Plik ustawienia.json jest tylko do odczytu')
    chmodSync(file, 0o644)
    await expect(writeFileAtomic(file, 'nowe')).rejects.toThrow('EPERM')
    expect(readFileSync(file, 'utf8')).toBe('stare')
    expect(readdirSync(dir)).toEqual(['ustawienia.json'])
  })
})
