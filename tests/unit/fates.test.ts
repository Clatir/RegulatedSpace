/** Where each thing of a removal for good is: only a proof says it. */
import { describe, expect, it } from 'vitest'
import { nowhereOf } from '@shared/bin'
import { fateOf, noProof } from '../../src/main/quarantine/fates'

const lies = (id: string) => [id, { id, path: `C:\\Temp\\${id}`, error: '' }] as const

describe('the fate of a thing', () => {
  it('is unknown until something proves it', () => {
    const p = noProof()
    expect(fateOf('q1', p)).toBe('unknown')
    p.gone.add('q1')
    expect(fateOf('q1', p)).toBe('gone')
    expect(fateOf('q2', p)).toBe('unknown')
  })
  it('what a later list shows has not gone, and what came back is at its place', () => {
    const p = { gone: new Set(['q1']), lies: new Map([lies('q1'), lies('q2')]), home: new Set(['q2']) }
    expect([fateOf('q1', p), fateOf('q2', p)]).toEqual(['lies', 'home'])
  })
})

it('only what somebody was asked to remove may be gone already', () => {
  const said = (r: Parameters<typeof nowhereOf>[0]) => nowhereOf(r).map((x) => [x.path, x.code, x.error!.includes('mogło już zostać usunięte')])
  const nowhere = ['C:\\a', 'Z:\\b']
  expect(said({ nowhere, unsure: true, unasked: ['Z:\\b'] })).toEqual([['C:\\a', 'nie-wiadomo', true], ['Z:\\b', 'nie-wiadomo', false]])
  expect(said({ nowhere })).toEqual([['C:\\a', 'nie-wiadomo', false], ['Z:\\b', 'nie-wiadomo', false]])
  expect(said({ unsure: true })).toEqual([])
})
