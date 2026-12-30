/** The „Szybkość” part of „Do zrobienia”: what the helper measured about speed. */
import { create } from 'zustand'
import type { Outcome } from '@shared/api'
import { diagnosisTodos } from '@shared/diagnosis'
import { slowTodos, speedTodos, uncheckedWords } from '@shared/slowTodo'
import type { TodoItem } from '@shared/todo'
import { errorText } from '../../lib/errors'
import { usePrograms } from '../programs/store'

export interface Speed {
  todos: TodoItem[]
  /** A reading that fails gives no item, so the page has to say what was not checked, and why. */
  unchecked: string[]
  /** Whether every reading gave something. */
  whole: boolean
}

/** The page only collects: one reading that breaks must not take what the others found. */
const settled = <T>(asked: Promise<Outcome<T>>): Promise<Outcome<T>> => asked.catch(() => ({ ok: false, error: 'Program napotkał błąd przy tym odczycie.' }))

export async function speed(): Promise<Speed> {
  const slow = window.rs.slow
  const [boots, impact, startup, sensors, facts, troubles, disks] = await Promise.all([settled(slow.boots()), settled(slow.impact()), settled(slow.startup()), settled(slow.sensors()), settled(slow.diagnosis()), settled(slow.troubles()), settled(slow.disks())])
  const old = slowTodos({ boots: boots.ok ? boots.value : [], impact: impact.ok ? impact.value : [], startup: startup.ok ? startup.value.entries : [], sensors: sensors.ok ? sensors.value : [] })
  const more = diagnosisTodos({ facts: facts.ok ? facts.value : null, troubles: troubles.ok ? troubles.value : null, disks: disks.ok ? disks.value : null, now: Date.now() })
  return { todos: speedTodos(old, more), unchecked: uncheckedWords({ boots, impact, startup, sensors, facts, troubles, disks }), whole: [boots, impact, startup, sensors, facts, troubles, disks].every((r) => r.ok) }
}

/** The answer outlives the page: it is on view at once on the next visit, while a newer one is on its way. */
export const useSpeed = create<{ data: Speed | null; error: string | null; loading: boolean }>(() => ({ data: null, error: null, loading: false }))
/** The seven readings keep the helper busy for seconds, and what they measure does not change by the minute. */
export const FRESH_MS = 3 * 60_000

let round = 0
let last: { of: string; at: number } | null = null
// What starts with Windows goes with its program.
usePrograms.subscribe((now, was) => {
  if ((now.finished && now.finished !== was.finished) || now.lastQueue !== was.lastQueue) last = null
})

/** `of`: whatever makes an earlier answer out of date once it differs (a change made here, another state of the helper). */
export async function loadSpeed(of: string): Promise<void> {
  if (last?.of === of && Date.now() - last.at < FRESH_MS) return
  const mine = ++round
  last = { of, at: Date.now() }
  useSpeed.setState({ loading: true })
  try {
    const data = await speed()
    if (mine !== round) return
    if (!data.whole) last = null
    useSpeed.setState({ data, error: null, loading: false })
  } catch (e) {
    if (mine !== round) return
    last = null
    useSpeed.setState({ data: null, error: errorText(e), loading: false })
  }
}
