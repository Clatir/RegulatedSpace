import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

/** One image of an NTFS volume made for the tests; what it is for stands in `opis`. */
export interface Obraz {
  nazwa: string
  opis: string
  rozmiar: number
  klaster: number
  sektor: number
  /** Some records cannot be read, and a scanner has to say so. */
  uszkodzony: boolean
  /** docs/kontrakty.md can be read in two ways here: a difference between two scanners is a question, not yet a mistake. */
  niejednoznaczny: boolean
}

const generator = fileURLToPath(new URL('generator.py', import.meta.url))

export const OBRAZY: Obraz[] = JSON.parse(execFileSync('python3', [generator, '--lista'], { encoding: 'utf8' }))

/** Makes the image unless it is already in the temporary folder (or in `folder`) and returns its path. */
export function zrobObraz(nazwa: string, folder?: string): string {
  return execFileSync('python3', [generator, nazwa, ...(folder ? [folder] : [])], { encoding: 'utf8' }).trim()
}
