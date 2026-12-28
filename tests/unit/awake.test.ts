import { describe, expect, it, vi } from 'vitest'
import { createAwake } from '../../src/main/awake'

describe('the computer awake during long work', () => {
  it('lets it sleep again when the work ends, also when it fails', async () => {
    const blocker = { start: vi.fn(() => 7), stop: vi.fn() }
    const awake = createAwake(blocker)
    expect(await awake(async () => (expect(blocker.stop).not.toHaveBeenCalled(), 'gotowe'))).toBe('gotowe')
    expect(blocker.start).toHaveBeenCalledWith('prevent-app-suspension')
    expect(blocker.stop).toHaveBeenCalledExactlyOnceWith(7)
    await expect(awake(async () => Promise.reject(new Error('błąd')))).rejects.toThrow('błąd')
    expect(blocker.stop).toHaveBeenCalledTimes(2)
  })
})
