/** The „Szybkość” part of „Do zrobienia”: what the helper measured about speed. */
import type { Outcome } from '@shared/api'
import { diagnosisTodos } from '@shared/diagnosis'
import { slowTodos, speedTodos, uncheckedWords } from '@shared/slowTodo'
import type { TodoItem } from '@shared/todo'

export interface Speed {
  todos: TodoItem[]
  /** A reading that fails gives no item, so the page has to say what was not checked, and why. */
  unchecked: string[]
}

/** The page only collects: one reading that breaks must not take what the others found. */
const settled = <T>(asked: Promise<Outcome<T>>): Promise<Outcome<T>> => asked.catch(() => ({ ok: false, error: 'Program napotkał błąd przy tym odczycie.' }))

export async function speed(): Promise<Speed> {
  const slow = window.rs.slow
  const [boots, impact, startup, sensors, facts, troubles, disks] = await Promise.all([settled(slow.boots()), settled(slow.impact()), settled(slow.startup()), settled(slow.sensors()), settled(slow.diagnosis()), settled(slow.troubles()), settled(slow.disks())])
  const old = slowTodos({ boots: boots.ok ? boots.value : [], impact: impact.ok ? impact.value : [], startup: startup.ok ? startup.value.entries : [], sensors: sensors.ok ? sensors.value : [] })
  const more = diagnosisTodos({ facts: facts.ok ? facts.value : null, troubles: troubles.ok ? troubles.value : null, disks: disks.ok ? disks.value : null, now: Date.now() })
  return { todos: speedTodos(old, more), unchecked: uncheckedWords({ boots, impact, startup, sensors, facts, troubles, disks }) }
}
