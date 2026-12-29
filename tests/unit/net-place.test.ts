/** Which paths are on a network disk, and where in it (helper/src/Common/NetPlace.cs). */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { able, Tool } from './quarantine-tool'

let tool: Tool
beforeAll(() => {
  if (able) tool = new Tool()
}, 180_000)
afterAll(() => tool?.remove())

const LETTERS = { N: '\\\\serwer\\dane', P: '\\\\serwer\\dane\\Zdjęcia\\', Q: '' }
type Place = { share: string; address: string; root: string; rest: string; path: string; unc: string; exact: string } | null
const places = (...paths: string[]): Place[] => tool.ask(...paths.map((path) => ({ of: 'net', path, letters: LETTERS }))).map((a) => a.place as Place)

describe.skipIf(!able)('a place on a network disk', () => {
  it('is told by the letter or by the address, with the share, the root and the rest', () => {
    expect(places('N:\\Filmy\\a.mkv', 'n:\\', '\\\\serwer\\dane\\Filmy\\a.mkv', '\\\\serwer\\dane', 'P:\\2019')).toEqual([
      { share: '\\\\serwer\\dane', address: '\\\\serwer\\dane', root: 'N:\\', rest: 'Filmy\\a.mkv', path: 'N:\\Filmy\\a.mkv', unc: '\\\\serwer\\dane\\Filmy\\a.mkv', exact: '\\\\?\\N:\\Filmy\\a.mkv' },
      { share: '\\\\serwer\\dane', address: '\\\\serwer\\dane', root: 'N:\\', rest: '', path: 'N:\\', unc: '\\\\serwer\\dane', exact: '\\\\?\\N:\\' },
      { share: '\\\\serwer\\dane', address: '\\\\serwer\\dane', root: '\\\\serwer\\dane\\', rest: 'Filmy\\a.mkv', path: '\\\\serwer\\dane\\Filmy\\a.mkv', unc: '\\\\serwer\\dane\\Filmy\\a.mkv', exact: '\\\\?\\UNC\\serwer\\dane\\Filmy\\a.mkv' },
      { share: '\\\\serwer\\dane', address: '\\\\serwer\\dane', root: '\\\\serwer\\dane\\', rest: '', path: '\\\\serwer\\dane\\', unc: '\\\\serwer\\dane', exact: '\\\\?\\UNC\\serwer\\dane\\' },
      { share: '\\\\serwer\\dane', address: '\\\\serwer\\dane\\Zdjęcia', root: 'P:\\', rest: '2019', path: 'P:\\2019', unc: '\\\\serwer\\dane\\Zdjęcia\\2019', exact: '\\\\?\\P:\\2019' }
    ])
  })

  it('keeps a letter whose address Windows does not say', () => {
    expect(places('Q:\\x')[0]).toMatchObject({ share: '', address: '', root: 'Q:\\', rest: 'x', unc: 'Q:\\x' })
  })

  it('of a share of this computer: the same place by its address', () => {
    const through = (path: string, folder: string): unknown => tool.ask({ of: 'through', path, share: '\\\\serwer\\dane', folder })[0]!.place
    expect(through('D:\\Praca\\a.txt', 'D:\\')).toBe('\\\\serwer\\dane\\Praca\\a.txt')
    expect(through('d:\\praca\\a.txt', 'D:\\Praca\\')).toBe('\\\\serwer\\dane\\a.txt')
    // The whole share lies in that place.
    for (const above of ['D:\\', 'D:\\Praca', 'D:\\Praca\\2019']) expect(through(above, 'D:\\Praca\\2019'), above).toBe('\\\\serwer\\dane')
    for (const other of ['E:\\Praca', 'D:\\Praca 2', 'D:\\Pra']) expect(through(other, 'D:\\Praca'), other).toBeNull()
  })

  it('is nothing for a disk of this computer, a device, a server without a folder and a path that is not full', () => {
    expect(places('C:\\Users\\Test', '\\\\?\\N:\\x', '\\\\.\\PhysicalDrive0', '\\\\serwer', '\\\\serwer\\', '\\\\\\dane\\x', 'N:x', 'Filmy', '\\Filmy', '')).toEqual(Array(10).fill(null))
  })
})
