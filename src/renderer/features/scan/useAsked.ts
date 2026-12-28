/** One question to the engine per subject and revision; the answers are kept, so a change of view does not ask again. */
import { useEffect, useState } from 'react'
import { errorText } from '../../lib/errors'

const answers = new Map<string, unknown>()
const KEEP = 24

export interface Asked<T> {
  data: T | null
  error: string | null
}

/**
 * `subject` names the question and its arguments, null = nothing to ask. A new `rev` asks again, the old answer to the
 * same subject staying on view meanwhile.
 */
export function useAsked<T>(subject: string | null, rev: number, ask: () => Promise<T>): Asked<T> {
  const key = subject === null ? null : `${subject}@${rev}`
  const [state, setState] = useState<{ subject: string | null; data: T | null; error: string | null }>({ subject: null, data: null, error: null })
  useEffect(() => {
    if (key === null) return
    if (answers.has(key)) return setState({ subject, data: answers.get(key) as T, error: null })
    let gone = false
    ask().then(
      (data) => {
        answers.set(key, data)
        for (const old of answers.keys()) {
          if (answers.size <= KEEP) break
          answers.delete(old)
        }
        if (!gone) setState({ subject, data, error: null })
      },
      (e: unknown) => !gone && setState({ subject, data: null, error: errorText(e) })
    )
    return () => void (gone = true)
  }, [key])
  if (key !== null && answers.has(key)) return { data: answers.get(key) as T, error: null }
  return subject !== null && state.subject === subject ? { data: state.data, error: state.error } : { data: null, error: null }
}
