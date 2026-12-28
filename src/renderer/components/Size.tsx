/** A size as it is written everywhere, with the exact number of bytes in the tooltip. */
import type { HTMLAttributes } from 'react'
import { formatExactBytes, formatSize, formatSizeChange } from '@shared/format'

export function Size({ bytes, change, ...rest }: { bytes: number | null | undefined; change?: boolean } & HTMLAttributes<HTMLSpanElement>) {
  return (
    <span title={formatExactBytes(bytes)} {...rest}>
      {change ? formatSizeChange(bytes) : formatSize(bytes)}
    </span>
  )
}
