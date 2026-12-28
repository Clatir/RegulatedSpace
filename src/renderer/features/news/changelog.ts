/** CHANGELOG.md as the window shows it: the versions, newest first, each with its opening words and its points. Pure. */
export interface News {
  version: string
  intro: string
  points: string[]
}

export function newsOf(markdown: string): News[] {
  const out: News[] = []
  let now: News | null = null
  for (const line of markdown.split(/\r?\n/)) {
    const head = /^## (\d+\.\d+\.\d+)\s*$/.exec(line)
    if (head) out.push((now = { version: head[1]!, intro: '', points: [] }))
    else if (!now || !line.trim()) continue
    else if (line.startsWith('- ')) now.points.push(line.slice(2).trim())
    else if (now.points.length) now.points[now.points.length - 1] += ` ${line.trim()}`
    else now.intro = `${now.intro} ${line.trim()}`.trim()
  }
  return out
}

const parts = (v: string): number[] => v.split('.').map(Number)
export function newer(a: string, b: string): boolean {
  const [x, y] = [parts(a), parts(b)]
  for (let i = 0; i < 3; i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) > (y[i] ?? 0)
  return false
}

/** What came after `since` up to this version; without `since`, this version alone. */
export const newsSince = (all: readonly News[], version: string, since: string | null): News[] => all.filter((n) => (since ? newer(n.version, since) && !newer(n.version, version) : n.version === version))
