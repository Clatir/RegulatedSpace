// The quarantine of network disks behind the made-up agent (docs/kontrakty.md 10). Nothing here touches a file: what lies on a
// disk is what its scan says (RS_FAKE_SCAN_<letter>), so numbers that do not come from there are refused as `zmienione`.
//
//   RS_FAKE_NET=1               the disk N: starts with things of this account in its quarantine (siec-1, siec-2); otherwise it is empty
//   RS_FAKE_NET_BIN=<text>      what the agent says of a server that has a bin of its own
//   RS_FAKE_NET_OTHERS=<text>   what the list says about things of somebody else
//   RS_FAKE_NET_SILENT=<file>   while this file is there, no network disk answers
//   RS_FAKE_NET_CHANGED=<text>  a path with this text is not what the scan saw any more
//   RS_FAKE_NET_CONSENT=deny    the consent for the network is refused; `allow` gives it also when RS_FAKE_CONSENT refuses the other
//   RS_FAKE_NET_PURGE=part      the connection breaks after the first thing is removed
//   RS_FAKE_NET_TAKEN=<text>    the old name of a path with this text is taken, so the thing comes back beside it
//   RS_FAKE_NET_ELSEWHERE=<text>  somebody has changed where a thing with this text goes back to since the first list
//   RS_FAKE_NET_REALLY=<bytes>  siec-2 has this many bytes on the disk, and its description says otherwise until it is weighed
//   RS_FAKE_NET_LINKS=1         the server does not say where its folders really lie
import { randomBytes } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'

const DAY = 24 * 60 * 60_000
const GB = 1024 ** 3
const QUARANTINE_DAYS = 14
const DIR = 1
/** Bytes of one value in the columns of RSSCAN01, in their order (src/shared/scanFormat.ts). */
const COLUMNS = { alloc: 8, size: 8, parent: 4, primary: 4, record: 4, nameAt: 4, flags: 4, mtime: 4, atime: 4, ctime: 4, seq: 2, nameLen: 1 }

/** Every path of a scan in small letters, with the sums of a folder. */
function contentOf(file, letter) {
  const b = readFileSync(file)
  const pad = (x) => Math.ceil(x / 8) * 8
  const rows = b.readUInt32LE(12)
  const at = {}
  let p = pad(24 + b.readUInt32LE(8))
  for (const [name, width] of Object.entries(COLUMNS)) {
    at[name] = p
    p += pad(rows * width)
  }
  const u32 = (column, i) => b.readUInt32LE(at[column] + i * 4)
  const all = []
  for (let i = 0; i < rows; i++) {
    const from = p + u32('nameAt', i) * 2
    const up = i ? all[b.readInt32LE(at.parent + i * 4)] : null
    const dir = (u32('flags', i) & DIR) !== 0
    const mtime = u32('mtime', i) * 1000
    const one = { up, path: up ? `${up.path}\\${b.toString('utf16le', from, from + b[at.nameLen + i] * 2)}` : `${letter}:`, dir, bytes: b.readDoubleLE(at.alloc + i * 8), files: dir ? 0 : 1, mtime, newest: Math.max(mtime, u32('ctime', i) * 1000) }
    all.push(one)
  }
  for (const { up, bytes, files, newest } of [...all].reverse()) {
    if (!up) continue
    up.bytes += bytes
    up.files += files
    up.newest = Math.max(up.newest, newest)
  }
  return new Map(all.map((x) => [x.path.toLowerCase(), x]))
}

/** `volumes`: the disks of the made-up computer. */
export function createNetData(env, volumes) {
  const letters = new Set(volumes.filter((v) => v.kind === 'network').map((v) => v.letter))
  const bin = new Map()
  const tickets = new Map()
  const scans = new Map()
  let version = 1
  const ok = (extra = {}) => ({ ok: true, ...extra })
  const no = (code, error) => ({ ok: false, code, error })
  const has = (path, what) => !!what && path.toLowerCase().includes(what.toLowerCase())
  const far = (path) => letters.has(path[0]) && path[1] === ':'
  const quiet = () => !!env.RS_FAKE_NET_SILENT && existsSync(env.RS_FAKE_NET_SILENT)
  const share = (letter) => volumes.find((v) => v.letter === letter)?.share ?? `\\\\serwer\\${letter === 'N' ? 'dane' : letter.toLowerCase()}`
  /** A row of `volumes` with what the agent says only of a network disk. */
  const disk = (v) => (letters.has(v.letter) ? { share: share(v.letter), own: false, ownFolder: null, ...v } : v)
  const sum = (items, key) => items.reduce((a, i) => a + i[key], 0)
  const keepIn = (item, id = `siec-${randomBytes(8).toString('hex')}`) => {
    bin.set(id, { id, expired: Date.now() - item.movedAt >= QUARANTINE_DAYS * DAY, share: share(item.path[0]), ...item })
    version++
    return id
  }
  if (env.RS_FAKE_NET === '1') {
    keepIn({ path: 'N:\\Archiwum\\kopia starego laptopa.zip', dir: false, bytes: 7 * GB, files: 1, movedAt: Date.now() - 19 * DAY, reason: 'Usunięte z ekranu „Dysk”' }, 'siec-1')
    keepIn({ path: 'N:\\Filmy\\urodziny.mkv', dir: false, bytes: 2 * GB, files: 1, movedAt: Date.now() - DAY, reason: 'Duplikat' }, 'siec-2')
  }

  /** What the disk says of a path now; null = it is not there. */
  function onDisk(path) {
    const letter = path[0]
    if ([...bin.values()].some((i) => `${path}\\`.toLowerCase().startsWith(`${i.path}\\`.toLowerCase()))) return null
    if (!scans.has(letter)) {
      const file = env[`RS_FAKE_SCAN_${letter}`]
      scans.set(letter, file && existsSync(file) ? contentOf(file, letter) : new Map())
    }
    return scans.get(letter).get(path.toLowerCase()) ?? null
  }
  const measured = (path) => {
    const m = onDisk(path)
    return m ? { path, dir: m.dir, record: 0, seq: 0, bytes: m.bytes, files: m.files, newest: m.newest, stamp: `n${m.bytes}-${m.newest}`, ...(m.dir && env.RS_FAKE_NET_LINKS && { note: 'Nie wiadomo, czy są tu skróty serwera do innych miejsc.' }) } : { path, code: 'brak', error: 'Nie ma takiego pliku ani folderu.' }
  }

  function put(m) {
    const one = (i) => {
      const refuse = (code, error) => ({ path: i.path, code, error })
      if (!far(i.path)) return refuse('odmowa', 'To nie jest dysk sieciowy.')
      if ((m.keep ?? []).some((k) => i.path === k || i.path.startsWith(`${k}\\`))) return refuse('odmowa', 'Oznaczone „nie ruszać”.')
      const now = onDisk(i.path)
      if (!now) return refuse('brak', 'Nie ma takiego pliku ani folderu.')
      const same = i.record === 0 && i.seq === 0 && i.bytes === now.bytes && i.files === now.files && (i.stamp ? i.stamp === measured(i.path).stamp : now.dir || i.mtime === now.mtime)
      if (!same || has(i.path, env.RS_FAKE_NET_CHANGED)) return refuse('zmienione', 'Rozmiar, liczba plików albo data nie zgadzają się z tym, co widział skan.')
      return { path: i.path, id: keepIn({ path: i.path, dir: now.dir, bytes: i.bytes, files: i.files, movedAt: Date.now(), reason: m.reason }) }
    }
    return ok({ results: m.items.map(one) })
  }

  function restore(m) {
    const { ids, expect } = m
    if (expect !== undefined && !(Array.isArray(expect) && expect.length === ids.length && expect.every((p) => p === null || typeof p === 'string'))) return no('argument', 'Zła lista miejsc powrotu.')
    version++
    const place = (path) => path.slice(1).toLowerCase()
    const one = (id, k) => {
      const item = bin.get(id)
      if (!item) return { id, code: 'brak', error: 'Tej pozycji nie ma już w kwarantannie.' }
      if (has(item.path, env.RS_FAKE_NET_ELSEWHERE) && !item.path.includes('Autostart')) item.path = item.path.replace(/[^\\]*$/, 'Autostart\\$&')
      const told = expect?.[k] ?? null
      if (told !== null && place(told) !== place(item.path)) return { id, code: 'zmienione', error: 'Opis tej rzeczy zmienił się, więc wróciłaby w inne miejsce. Została w kwarantannie.' }
      bin.delete(id)
      return has(item.path, env.RS_FAKE_NET_TAKEN) ? { id, path: item.path.replace(/(\.[^.\\]*)?$/, ' (1)$1'), renamed: true } : { id, path: item.path }
    }
    return ok({ results: ids.map(one) })
  }

  const note = env.RS_FAKE_NET_BIN ? { note: env.RS_FAKE_NET_BIN } : {}
  const proofOf = (ids) => ids.map((id) => `${id}:${bin.get(id)?.bytes}`).join(',')
  function weigh(m) {
    const items = m.ids.map((id) => bin.get(id))
    if (items.some((i) => !i)) return no('brak', 'Części pozycji nie ma już w kwarantannie.')
    const other = m.ids.includes('siec-2') && Number(env.RS_FAKE_NET_REALLY)
    if (other) {
      bin.get('siec-2').bytes = other
      version++
    }
    return ok({ files: sum(items, 'files'), bytes: sum(items, 'bytes'), paths: items.slice(0, 200).map((i) => i.path), morePaths: Math.max(0, items.length - 200), proof: proofOf(m.ids), ...note })
  }

  function purge(m) {
    const t = tickets.get(m.ticketId)
    tickets.delete(m.ticketId)
    if (!t?.given) return no('zgoda', 'Zgoda jest nieważna.')
    if (t.proof !== proofOf(m.ids)) return no('zmienione', 'Od zgody coś się zmieniło, więc nic nie zostało usunięte.')
    version++
    const all = env.RS_FAKE_NET_PURGE !== 'part'
    const gone = (all ? m.ids : m.ids.slice(0, 1)).map((id) => bin.get(id))
    for (const { id } of gone) bin.delete(id)
    const numbers = { files: sum(gone, 'files'), bytes: sum(gone, 'bytes') }
    if (all) return ok({ ...numbers, ...note, results: m.ids.map((id) => ({ id })) })
    return { ...no('czesciowo', 'Połączenie z dyskiem sieciowym zostało przerwane.'), ...numbers, results: m.ids.map((id) => (bin.has(id) ? { id, code: 'blad', error: 'Dysk sieciowy przestał odpowiadać.' } : { id })) }
  }

  /** The reply to a command of the agent, null when it is none of these. `rest`: who answers about the disks of this computer. */
  function agent(m, rest) {
    if (m.cmd === 'files.measure' && m.paths.some(far)) {
      const near = m.paths.filter((p) => !far(p))
      const { beside, ...asked } = m
      const nearby = beside?.filter((p) => !far(p)) ?? []
      const other = near.length ? rest({ ...asked, paths: near, ...(nearby.length && { beside: nearby }) }) : ok({ items: [] })
      if (!other?.ok) return other
      return ok({ ...(beside && { beside: beside.map((path) => other.beside?.find((b) => b.path === path) ?? { path, names: [] }) }), items: m.paths.map((path) => (far(path) ? measured(path) : other.items.find((i) => i.path === path))) })
    }
    if (!m.cmd.startsWith('net.')) return null
    if (m.cmd === 'net.list') {
      const lost = quiet() ? [...letters].map((l) => ({ share: share(l), text: `Dysk sieciowy ${l}: nie odpowiada, więc nie wiadomo, co leży w jego kwarantannie.` })) : []
      return ok({
        items: quiet() ? [] : [...bin.values()].slice(m.offset, m.offset + 20),
        total: quiet() ? 0 : bin.size,
        version,
        gaps: [...(env.RS_FAKE_NET_OTHERS ? [env.RS_FAKE_NET_OTHERS] : []), ...lost.map((g) => g.text)],
        gapsOf: lost
      })
    }
    if (quiet()) return no('blad', 'Dysk sieciowy nie odpowiada.')
    const known = { 'net.put': put, 'net.restore': restore, 'net.weigh': weigh, 'net.purge': purge }[m.cmd]
    return known ? known(m) : null
  }

  /** The reply to a command of the service, null when it is none of these. */
  function service(call) {
    if (call.cmd !== 'net.ticket') return null
    const ticketId = randomBytes(8).toString('hex')
    const summary = `Usunięcie na stałe z dysku sieciowego: ${call.files} plików`
    tickets.set(ticketId, { summary, proof: call.proof })
    return ok({ ticketId, summary })
  }

  /** The consent of Windows; null for a ticket of somebody else. It removes nothing: the agent does. */
  function consent(m) {
    const t = tickets.get(m.ticketId)
    if (!t) return null
    if (t.summary !== m.summary) return no('bilet', 'Bilet jest nieważny.')
    if ((env.RS_FAKE_NET_CONSENT ?? env.RS_FAKE_CONSENT) === 'deny') {
      tickets.delete(m.ticketId)
      return no('zgoda', 'Nie wyrażono zgody w oknie Windowsa, więc nic nie zostało usunięte.')
    }
    t.given = true
    return ok()
  }

  return { agent, service, consent, disk }
}
