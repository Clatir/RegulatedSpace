#!/usr/bin/env node
/**
 * PresentMon (GameTechDev, MIT) for the frames of games in a recording (D55). Its version, address and SHA-256 are in
 * helper/presentmon.json and nowhere else. Downloaded once into build/helper, only on Windows and only by the build:
 * build-helper.mjs puts it inside rs-setup.exe. A file with another sum stops the build.
 *
 * node scripts/presentmon.mjs   – downloads and checks it (Windows; elsewhere it says that it is left out)
 */
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))
export const PRESENTMON = JSON.parse(readFileSync(join(root, 'helper', 'presentmon.json'), 'utf8'))
/** Where the build keeps it, for the ordinary and for the test helper. */
export const PLACE = join(root, 'build', 'helper')

const TRIES = 3
const sumOf = (bytes) => createHash('sha256').update(bytes).digest('hex')
const other = (is) => `suma SHA-256 to ${is}`

/** null = it is there and it is the one; otherwise a sentence. */
export function trouble(path, sha256 = PRESENTMON.sha256) {
  if (!existsSync(path)) return `Brak pliku ${path}.`
  const is = sumOf(readFileSync(path))
  return is === sha256 ? null : `${path}: ${other(is)}, a w helper/presentmon.json zapisano ${sha256}.`
}

async function download(url) {
  const r = await fetch(url, { signal: AbortSignal.timeout(60_000) })
  if (!r.ok) throw new Error(`${url}: odpowiedź ${r.status}`)
  return Buffer.from(await r.arrayBuffer())
}

/** The path of the checked file in `dir`; throws with a sentence. */
export async function fetched(dir, { pinned = PRESENTMON, get = download, wait = 2000 } = {}) {
  const at = join(dir, pinned.file)
  if (trouble(at, pinned.sha256) === null) return at
  let bytes
  for (let i = 1; !bytes; i++) {
    try {
      bytes = await get(pinned.url)
    } catch (e) {
      if (i === TRIES) throw new Error(`Nie udało się pobrać PresentMon: ${e.cause?.message ?? e.message}`, { cause: e })
      await new Promise((r) => setTimeout(r, wait * i))
    }
  }
  const is = sumOf(bytes)
  if (is !== pinned.sha256) throw new Error(`Pobrany PresentMon to nie ten plik: ${other(is)}, a w helper/presentmon.json zapisano ${pinned.sha256}. Nie zmieniaj zapisanej sumy bez drugiego źródła.`)
  mkdirSync(dir, { recursive: true })
  rmSync(at, { force: true })
  writeFileSync(`${at}.part`, bytes)
  renameSync(`${at}.part`, at)
  return at
}

/** null = the folder with the built helper has PresentMon and rs-setup.exe carries it; otherwise a sentence. For the installer. */
export function notCarried(dir = PLACE, pinned = PRESENTMON) {
  const at = join(dir, pinned.file)
  const wrong = trouble(at, pinned.sha256)
  if (wrong) return wrong
  const setup = join(dir, 'rs-setup.exe')
  return existsSync(setup) && readFileSync(setup).includes(readFileSync(at)) ? null : `rs-setup.exe w ${dir} nie zawiera ${pinned.file}. Zbuduj pomocnika na Windowsie: npm run build:helper.`
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  if (process.platform !== 'win32') console.log('PresentMon: pobierany tylko na Windowsie – pominięty.')
  else
    fetched(PLACE).then(
      (at) => console.log(`${at}: suma zgodna z helper/presentmon.json`),
      (e) => {
        console.error(e.message)
        process.exitCode = 1
      }
    )
}
