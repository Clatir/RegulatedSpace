// Moving to another disk and „only in the cloud” (docs/kontrakty.md 9) without a single file touched.
//
//   RS_FAKE_MOVE_MS=<n>        how long one step of the move takes (default 40)
//   RS_FAKE_MOVE=fail          the copying ends with an error; =refuse, it does not even begin
//   RS_FAKE_MOVE_NOTE=<text>   what `move.check` says about the new place
//   RS_FAKE_LEFT=<path>        a copy left by a broken off move; gone once the quarantine has it
//   RS_FAKE_CLOUD=<n>          so many files of the place are not in the cloud yet
//   RS_FAKE_PINNED=<n>         so many files and folders were to be kept on this device always

import { existsSync, readFileSync } from 'node:fs'

/** Bytes of one value in the columns of RSSCAN01, in their order (src/shared/scanFormat.ts). */
const COLUMNS = { alloc: 8, size: 8, parent: 4, primary: 4, record: 4, nameAt: 4, flags: 4, mtime: 4, atime: 4, ctime: 4, seq: 2, nameLen: 1 }

/** The numbers the scan has for a path: the real service would say the same as long as nobody touched the thing. */
function numbersOf(file, path) {
  if (!file || !existsSync(file)) return null
  const b = readFileSync(file)
  const pad = (x) => Math.ceil(x / 8) * 8
  const rows = b.readUInt32LE(12)
  const at = {}
  let p = pad(24 + b.readUInt32LE(8))
  for (const [name, width] of Object.entries(COLUMNS)) {
    at[name] = p
    p += pad(rows * width)
  }
  const names = p
  const u32 = (column, i) => b.readUInt32LE(at[column] + i * 4)
  const nameOf = (i) => b.toString('utf16le', names + u32('nameAt', i) * 2, names + (u32('nameAt', i) + b[at.nameLen + i]) * 2)
  let i = 0
  for (const part of path.split('\\').slice(1)) {
    let next = i + 1
    while (next < rows && !(b.readInt32LE(at.parent + next * 4) === i && nameOf(next) === part)) next++
    if (next >= rows) return null
    i = next
  }
  return { record: u32('record', i), seq: b.readUInt16LE(at.seq + i * 2), bytes: b.readDoubleLE(at.alloc + i * 8), files: 1 }
}

/** `away(path)`: the quarantine has it. */
export function createMoveData(env, out, away) {
  const tick = Number(env.RS_FAKE_MOVE_MS ?? 40)
  let now = null

  const refused = () => (env.RS_FAKE_MOVE === 'refuse' ? { ok: false, code: 'odmowa', error: 'To ten sam dysk. Przeniesienie nie zwolniłoby na nim miejsca.' } : null)

  function start(m) {
    if (refused()) return refused()
    if (now) return { ok: false, code: 'zajete', error: 'Trwa już przenoszenie.' }
    const moveId = `m${Date.now()}`
    const total = 200
    let done = 0
    const next = () => {
      done += 10
      if (env.RS_FAKE_MOVE === 'fail' && done >= 100) {
        now = null
        return out({ type: 'move.failed', moveId, code: 'zmienione', error: 'Plik zmienił się w trakcie kopiowania. Oryginał jest na swoim miejscu.' })
      }
      if (done > total) {
        now = null
        return out({ type: 'move.done', moveId, path: m.path, to: m.to, record: 1000, seq: 1, bytes: 1024 ** 3, files: 1, shared: false })
      }
      out({ type: 'move.progress', moveId, phase: done <= total / 2 ? 'copy' : 'compare', done: done * 1024 ** 2, total: total * 1024 ** 2 })
      now = { moveId, timer: setTimeout(next, tick) }
    }
    now = { moveId, timer: setTimeout(next, tick) }
    return { ok: true, moveId }
  }

  return (m) => {
    switch (m.cmd) {
      case 'files.measure': {
        // Only of what is to be moved; the page „Programy” asks about folders that the made-up disk does not have.
        const numbers = m.leaving && m.paths.map((path) => numbersOf(env.RS_FAKE_SCAN, path))
        return numbers && numbers.every(Boolean) ? { ok: true, items: numbers.map((n, k) => ({ path: m.paths[k], dir: false, stamp: 's1', ...n })) } : null
      }
      case 'move.check':
        return refused() ?? { ok: true, notes: env.RS_FAKE_MOVE_NOTE ? [env.RS_FAKE_MOVE_NOTE] : [] }
      case 'move.left':
        return now ? { ok: false, code: 'zajete', error: 'Trwa przenoszenie.' } : { ok: true, items: env.RS_FAKE_LEFT && !away(env.RS_FAKE_LEFT) ? [{ id: '0123456789abcdef', path: env.RS_FAKE_LEFT, from: 'C:\\Users\\Test\\Videos\\nagranie.mkv' }] : [] }
      case 'move.start':
        return start(m)
      case 'move.cancel':
        if (now?.moveId !== m.moveId) return { ok: false, code: 'brak', error: 'Nie ma takiego przenoszenia.' }
        clearTimeout(now.timer)
        now = null
        setTimeout(() => out({ type: 'move.cancelled', moveId: m.moveId }))
        return { ok: true }
      case 'cloud.free': {
        const waits = Number(env.RS_FAKE_CLOUD ?? 0)
        return { ok: true, freed: 12, already: 3, skipped: waits, unpinned: Number(env.RS_FAKE_PINNED ?? 0), bytes: 3 * 1024 ** 3, reasons: waits ? [{ reason: 'Chmura nie ma jeszcze ostatnich zmian tego pliku. Poczekaj, aż się zsynchronizuje.', count: waits, example: `${m.path}\\nowy.docx` }] : [] }
      }
      default:
        return null
    }
  }
}
