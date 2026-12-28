/** Where the window was (`window.json` in the app data). Written while the program ends, so synchronously. */
import { readFileSync, renameSync, writeFileSync } from 'node:fs'
import { z } from 'zod'

const Place = z.strictObject({
  x: z.number().int(),
  y: z.number().int(),
  width: z.number().int().min(200),
  height: z.number().int().min(200),
  maximized: z.boolean()
})

export type WindowPlace = z.infer<typeof Place>

export function readPlace(file: string): WindowPlace | null {
  try {
    return Place.parse(JSON.parse(readFileSync(file, 'utf8')))
  } catch {
    return null
  }
}

export function writePlace(file: string, place: WindowPlace): void {
  writeFileSync(`${file}.tmp`, JSON.stringify(place))
  renameSync(`${file}.tmp`, file)
}
