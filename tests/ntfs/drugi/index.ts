import { execFileSync, spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

export interface Wynik {
  wolumin: { klaster: number; klastry: number; rekord: number; fragmenty_tablicy: number; rekordy_rozszerzajace: number }
  suma: number
  mapa: { klastry: number; bajty: number; roznica: number; niczyje: number[][]; policzone_a_wolne: number[][] }
  konta: Record<string, { bajty: number | null; liczba: number }>
  foldery: { sciezka: string; rekord: number | null; bajty: number; pliki: number }[]
  pliki: { sciezka: string; rekord: number; folder: boolean; glowna: boolean; bajty: number; rozmiar: number; atrybuty: [number, string, number][] }[]
  bledy: string[]
}

export const program = (nazwa: string) => fileURLToPath(new URL(nazwa, import.meta.url))

/** The second scanner on an image: the parsed result; the JSON itself stays in `wynik`. */
export function drugiSkaner(obraz: string, wynik: string): Wynik {
  execFileSync('python3', [program('drugi_skaner.py'), obraz, '--pliki', '--wynik', wynik])
  return JSON.parse(readFileSync(wynik, 'utf8'))
}

/** porownaj.py: exit code and everything it printed. */
export function porownaj(rss: string, json: string): { kod: number | null; tekst: string } {
  const p = spawnSync('python3', [program('porownaj.py'), rss, json], { encoding: 'utf8' })
  return { kod: p.status, tekst: p.stdout + p.stderr }
}
