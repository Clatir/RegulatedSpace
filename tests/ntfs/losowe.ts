/** The same random work on a mounted image for the same seed: files and folders made, changed, linked, moved and deleted. */
import { appendFileSync, linkSync, mkdirSync, readdirSync, renameSync, rmSync, truncateSync, unlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { randomBytes } from 'node:crypto'

/** Numbers from 0 to 1 (mulberry32). */
export function seeded(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** A full disk, a folder that is not empty and too many names stop one step, not the test. */
const EXPECTED = ['ENOSPC', 'ENOTEMPTY', 'EINVAL', 'EEXIST', 'ENOENT', 'EOPNOTSUPP', 'EMLINK']

export function randomWork(root: string, random: () => number, steps: number, tag: string): void {
  for (let i = 0; i < steps; i++) {
    const files: string[] = [], folders = ['']
    const visit = (folder: string): void => {
      for (const e of readdirSync(join(root, folder), { withFileTypes: true })) {
        const path = join(folder, e.name)
        if (e.isDirectory()) { folders.push(path); visit(path) } else if (!/^f\d+$/.test(e.name)) files.push(path)
      }
    }
    visit('')
    const file = files[Math.floor(random() * files.length)], to = folders[Math.floor(random() * folders.length)]!
    const what = random()
    try {
      if (what < 0.2 || !file) writeFileSync(join(root, to, `${tag}${i}`), randomBytes(Math.floor(random() * random() * 900_000)))
      else if (what < 0.35) unlinkSync(join(root, file))
      else if (what < 0.5) appendFileSync(join(root, file), randomBytes(Math.floor(random() * 500_000)))
      else if (what < 0.62) truncateSync(join(root, file), Math.floor(random() * 400_000))
      else if (what < 0.72) renameSync(join(root, file), join(root, to, `r${tag}${i} z dłuższą nazwą`))
      else if (what < 0.84) for (let j = 0; j < 1 + random() * 8; j++) linkSync(join(root, file), join(root, to, `l${tag}${i}-${j} ${'x'.repeat(Math.floor(random() * 80))}`))
      else if (what < 0.92) mkdirSync(join(root, to, `d${tag}${i}`))
      else if (what < 0.97 && folders.length > 2) {
        const moved = folders[1 + Math.floor(random() * (folders.length - 1))]!
        if (!to.startsWith(moved)) renameSync(join(root, moved), join(root, to, `m${tag}${i}`))
      } else if (folders.length > 3) rmSync(join(root, folders[1 + Math.floor(random() * (folders.length - 1))]!), { recursive: true, force: true })
    } catch (e) {
      if (!EXPECTED.includes((e as NodeJS.ErrnoException).code!)) throw e
    }
  }
}
