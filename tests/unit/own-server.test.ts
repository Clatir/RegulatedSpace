/** Whether the server of a network disk is this very computer (helper/src/Common/OwnServer.cs), told without asking the network. */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { able, Tool } from './quarantine-tool'

let tool: Tool
beforeAll(() => {
  if (able) tool = new Tool()
}, 180_000)
afterAll(() => tool?.remove())

const THIS = { names: ['KOMPUTER', 'komputer'], domain: 'firma.local', addresses: ['192.168.1.20', 'fe80::1c2d%7', '2001:db8::5'] }
const own = (shares: string[], of: object = THIS): unknown[] => tool.ask(...shares.map((share) => ({ of: 'own', ...of, share }))).map((a) => a.own)

describe.skipIf(!able)('the server of a share', () => {
  it('is this computer under each of its names and addresses', () => {
    const shares = ['\\\\komputer\\dane', '\\\\KOMPUTER\\C$\\x', '\\\\Komputer.firma.local\\dane', '\\\\komputer.\\dane', '\\\\localhost\\dane', '\\\\.\\dane', '\\\\127.0.0.1\\dane', '\\\\127.3.2.1\\dane', '\\\\192.168.1.20\\dane', '\\\\2001-db8--5.ipv6-literal.net\\dane', '\\\\fe80--1c2ds7.ipv6-literal.net\\dane', '\\\\0--1.ipv6-literal.net\\dane', '\\\\komputer@SSL\\DavWWWRoot']
    expect(own(shares)).toEqual(shares.map(() => true))
  })
  it('is another one under any other name or address', () => {
    const shares = ['\\\\serwer\\dane', '\\\\komputer2\\dane', '\\\\komputer.inna.pl\\dane', '\\\\192.168.1.2\\dane', '\\\\192.168.1.200\\dane', '\\\\2001-db8--6.ipv6-literal.net\\dane']
    expect(own(shares)).toEqual(shares.map(() => false))
  })
  it('is not known when Windows does not say the address, and for a domain, which any of its servers may stand for', () => {
    expect(own(['', 'Z:\\', '\\\\firma.local\\dfs\\dane', '\\\\FIRMA\\dfs\\dane'])).toEqual([null, null, null, null])
    expect(own(['\\\\192.168.1.20\\dane', '\\\\127.0.0.1\\dane', '\\\\serwer\\dane'], { names: ['komputer'], domain: '' })).toEqual([null, true, false])
  })
})
