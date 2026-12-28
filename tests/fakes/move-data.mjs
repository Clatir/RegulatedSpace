// Moving to another disk and „only in the cloud” (docs/kontrakty.md 9) without a single file touched.
//
//   RS_FAKE_MOVE_MS=<n>        how long one step of the move takes (default 40)
//   RS_FAKE_MOVE=fail          the copying ends with an error; =refuse, it does not even begin
//   RS_FAKE_CLOUD=<n>          so many files of the place are not in the cloud yet

export function createMoveData(env, out) {
  const tick = Number(env.RS_FAKE_MOVE_MS ?? 40)
  let now = null

  function start(m) {
    if (env.RS_FAKE_MOVE === 'refuse') return { ok: false, code: 'odmowa', error: 'To ten sam dysk. Przeniesienie nie zwolniłoby na nim miejsca.' }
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
        return { ok: true, freed: 12, already: 3, skipped: waits, bytes: 3 * 1024 ** 3, reasons: waits ? [{ reason: 'Chmura nie ma jeszcze ostatnich zmian tego pliku. Poczekaj, aż się zsynchronizuje.', count: waits, example: `${m.path}\\nowy.docx` }] : [] }
      }
      default:
        return null
    }
  }
}
