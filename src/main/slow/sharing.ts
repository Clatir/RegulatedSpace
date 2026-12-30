/** One reading for everybody who asks the same slow question, and time enough for its answer. */
import type { CommandArgs, HelperReply } from '@shared/protocol'

export interface ReadingLink {
  agent(cmd: string, args?: CommandArgs, ms?: number): Promise<HelperReply>
  service(cmd: string, args?: CommandArgs): Promise<HelperReply>
  consent(ticketId: string, summary: string): Promise<HelperReply>
}

/** On a disk that has just started a list takes a minute. The agent goes on after we give up, so another try would only read beside it. */
export const READ_MS = 120_000

const READS: readonly string[] = [
  ...['startup.list', 'startup.other', 'tasks.list', 'services.list', 'addons.list', 'sensors.read', 'system.facts', 'diagnosis.read', 'troubles.list'],
  ...['changes.list', 'startup.impact', 'boot.history', 'boot.delays', 'disks.health']
]
const CHANGES: readonly string[] = ['startup.set', 'task.set', 'service.set', 'service.stop', 'system.set', 'addon.set', 'change.undo', 'display.try', 'display.keep', 'display.set', 'display.drop']

/** `forget`: something else has changed what is read, so the next question is not answered by a reading that began before. */
export function sharing(link: ReadingLink): Omit<ReadingLink, 'agent'> & { agent(cmd: string, args?: CommandArgs, ms?: number): Promise<HelperReply>; forget(): void } {
  const under = new Map<string, Promise<HelperReply>>()
  const forget = (): void => under.clear()
  const ask = (cmd: string, args: CommandArgs | undefined, send: () => Promise<HelperReply>): Promise<HelperReply> => {
    if (CHANGES.includes(cmd)) return send().finally(forget)
    if (!READS.includes(cmd)) return send()
    const key = `${cmd} ${JSON.stringify(args ?? {})}`
    const now = under.get(key)
    if (now) return now
    const mine = send().finally(() => {
      if (under.get(key) === mine) under.delete(key)
    })
    under.set(key, mine)
    return mine
  }
  return {
    agent: (cmd, args, ms) => ask(cmd, args, () => link.agent(cmd, args, READS.includes(cmd) ? READ_MS : ms)),
    service: (cmd, args) => ask(cmd, args, () => link.service(cmd, args)),
    consent: (ticketId, summary) => link.consent(ticketId, summary).finally(forget),
    forget
  }
}
