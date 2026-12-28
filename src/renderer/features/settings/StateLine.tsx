import { cx } from '../../components/ui'
import type { Tone } from './texts'

const TONE: Record<Tone, string> = { plain: 'text-fg', good: 'text-accent', warn: 'text-warn', error: 'text-danger' }

export function StateLine({ text, tone, 'data-testid': testId }: { text: string; tone: Tone; 'data-testid'?: string }) {
  return (
    <p role="status" className={cx('selectable leading-snug [overflow-wrap:anywhere]', TONE[tone])} data-testid={testId}>
      {text}
    </p>
  )
}
