/** Small parts shared by the views of a scan: colours of kinds, the share bar, the name of a place. */
import type { KindId, NodeRow } from '@shared/api'
import { formatPercent, formatSize, UNKNOWN } from '@shared/format'
import { F } from '@shared/scanFormat'
import type { ThemeTokens } from '@shared/theme'
import { FileIcon, FolderIcon } from '../../components/icons'
import { flagWords } from './words'

/** Music shares the films' colour, the quarantine that of the bin: eight hues stay apart, three greys are for what is not the user's own. */
export type KindGroup = Exclude<KindId, 'muzyka' | 'kwarantanna'>

export const kindGroup = (kind: KindId): KindGroup => (kind === 'muzyka' ? 'filmy' : kind === 'kwarantanna' ? 'kosz' : kind)

export const kindToken = (kind: KindId): keyof ThemeTokens => {
  const g = kindGroup(kind)
  return `kind${g[0]!.toUpperCase()}${g.slice(1)}` as keyof ThemeTokens
}

export const kindColor = (kind: KindId): string => `var(--color-kind-${kindGroup(kind)})`

export const Swatch = ({ kind }: { kind: KindId }) => <span aria-hidden="true" className="inline-block h-[10px] w-[10px] shrink-0 rounded-[3px]" style={{ background: kindColor(kind) }} />

/** The part of a whole as a bar and a percentage; nothing to divide by = „nie wiadomo”. */
export function Share({ part, whole }: { part: number; whole: number }) {
  return (
    <span className="flex items-center gap-2">
      <span aria-hidden="true" className="h-[6px] min-w-0 flex-1 overflow-hidden rounded-full bg-line">
        <span className="block h-full rounded-full bg-accent" style={{ width: `${whole > 0 ? Math.max(0, Math.min(100, (part / whole) * 100)) : 0}%` }} />
      </span>
      <span className="num w-[44px] shrink-0 text-right text-[12px] whitespace-nowrap text-muted">{whole > 0 ? formatPercent(part, whole).replace('poniżej\u00a0', '<') : UNKNOWN}</span>
    </span>
  )
}

/** A folder that could not be read has no size: „nie wiadomo”, never 0 B. */
export const sizeOf = (row: NodeRow): string => (row.flags & F.DENIED ? UNKNOWN : formatSize(row.alloc))

export function Marks({ row }: { row: NodeRow }) {
  return (
    <>
      {flagWords(row).map((word) => (
        <span key={word} title={word} className="min-w-0 truncate rounded-[4px] border border-line-strong px-1 text-[11px] leading-[15px] text-muted">
          {word}
        </span>
      ))}
    </>
  )
}

export const KindOfRow = ({ dir }: { dir: boolean }) => <span className="shrink-0 text-muted">{dir ? <FolderIcon /> : <FileIcon />}</span>

/** The second line of a found thing: where it lies, and in the quarantine what it is, because its name there says nothing. */
export const placeOf = (row: NodeRow): string => (row.kind === 'kwarantanna' && row.note ? row.note : folderOf(row.path, row.name))

/** Where a place lies: its full path without its own name. */
export function folderOf(path: string, name: string): string {
  const up = path.slice(0, path.length - name.length)
  return up.length > 3 ? up.replace(/\\$/, '') : up
}
