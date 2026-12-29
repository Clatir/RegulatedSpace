/** The short list of Windows services (D20): the document the owner reads and the helper's list are the same. */
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const code = readFileSync('helper/src/Common/WindowsServices.cs', 'utf8')
const doc = readFileSync('docs/uslugi-windowsa.md', 'utf8')
const listed = [...code.matchAll(/new WindowsService\("(\w+)", "(manual|delayed)", "([^"]+)", (true|false)\)/g)].map((m) => ({ key: m[1]!, start: m[2]!, effect: m[3]!, approved: m[4] === 'true' }))

describe('services of Windows that may be changed', () => {
  it('has at most ten, each with its effect, the same as in the document', () => {
    expect(listed.length).toBe((code.match(/new WindowsService\(/g) ?? []).length)
    expect(listed.length).toBeGreaterThan(0)
    expect(listed.length).toBeLessThanOrEqual(10)
    for (const s of listed) expect(s.effect, s.key).toMatch(/\.$/)
    const rows = [...doc.matchAll(/^\| `(\w+)`[^|]*\| ([^|]+) \|/gm)].map((m) => [m[1], m[2] === 'start opóźniony' ? 'delayed' : 'manual'])
    expect(listed.map((s) => [s.key, s.start])).toEqual(rows)
  })

  it('never names updates, security, the firewall, network, sound or SSH', () => {
    const never = /^(wuauserv|UsoSvc|WaaSMedicSvc|BITS|DoSvc|TrustedInstaller|CryptSvc|WinDefend|WdNisSvc|Sense|SecurityHealthService|wscsvc|mpssvc|BFE|Dhcp|Dnscache|NlaSvc|nsi|netprofm|WlanSvc|LanmanWorkstation|LanmanServer|iphlpsvc|RpcSs|Audiosrv|AudioEndpointBuilder|sshd|ssh-agent|DPS)$/i
    for (const s of listed) expect(s.key).not.toMatch(never)
  })

  // A new one stays `false` until the owner says so; then it comes here together with the number of the decision.
  it('changes only what the owner approved (D56)', () => {
    expect(listed.filter((s) => s.approved).map((s) => `${s.key} ${s.start}`)).toEqual(['SysMain manual', 'WSearch delayed', 'DiagTrack manual', 'MapsBroker manual', 'PcaSvc manual', 'TrkWks manual', 'stisvc manual', 'Spooler manual'])
  })

  it('says that without SysMain this program too knows less: Prefetch gives the dates of use (spec. 9)', () => {
    expect(listed.find((s) => s.key === 'SysMain')!.effect).toContain('kiedy ostatnio używano programów')
  })
})
