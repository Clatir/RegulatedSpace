/** Long work on files is not cut in half by a computer that falls asleep; the screen may still go dark. */
interface Blocker {
  start(type: 'prevent-app-suspension'): number
  stop(id: number): unknown
}

export function createAwake(blocker: Blocker): <T>(work: () => Promise<T>) => Promise<T> {
  return async (work) => {
    const id = blocker.start('prevent-app-suspension')
    try {
      return await work()
    } finally {
      blocker.stop(id)
    }
  }
}
